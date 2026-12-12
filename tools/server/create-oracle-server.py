# Keeps asking Oracle for the free Ampere server (2 CPU/12 GB, then 1 CPU/6 GB) every 2 minutes until it gets one; writes the address to server-result.txt.
# Run: <python with the oci package> tools/server/create-oracle-server.py
import os
SECRETS = os.environ.get("BX_SECRETS", os.path.join(os.path.expanduser("~"), ".bx-secrets"))
import oci, time, datetime, sys
cfg = oci.config.from_file(os.path.join(SECRETS, "oci", "config"))
t = cfg["tenancy"]
idn = oci.identity.IdentityClient(cfg); comp = oci.core.ComputeClient(cfg); net = oci.core.VirtualNetworkClient(cfg)
ad = idn.list_availability_domains(t).data[0].name
subnet = [s for s in net.list_subnets(t).data if s.lifecycle_state == "AVAILABLE" and not s.prohibit_public_ip_on_vnic][0].id
img = comp.list_images(t, operating_system="Canonical Ubuntu", operating_system_version="24.04", shape="VM.Standard.A1.Flex", sort_by="TIMECREATED", sort_order="DESC").data[0].id
ssh = open(os.path.join(os.path.expanduser("~"), ".ssh", "bx_oracle.pub")).read().strip()
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "server-result.txt")
def log(m): print(datetime.datetime.now().strftime("%H:%M:%S"), m, flush=True)
def existing():
    return [i for i in comp.list_instances(t).data if i.display_name == "bx-web" and i.lifecycle_state not in ("TERMINATED", "TERMINATING")]
attempt = 0
while True:
    ex = existing()
    if ex:
        inst = ex[0]; break
    for ocpus, mem in ((2, 12), (1, 6)):
        attempt += 1
        try:
            d = oci.core.models.LaunchInstanceDetails(
                availability_domain=ad, compartment_id=t, display_name="bx-web", shape="VM.Standard.A1.Flex",
                shape_config=oci.core.models.LaunchInstanceShapeConfigDetails(ocpus=ocpus, memory_in_gbs=mem),
                source_details=oci.core.models.InstanceSourceViaImageDetails(image_id=img, boot_volume_size_in_gbs=50),
                create_vnic_details=oci.core.models.CreateVnicDetails(subnet_id=subnet, assign_public_ip=True),
                metadata={"ssh_authorized_keys": ssh})
            inst = comp.launch_instance(d).data
            log(f"CREATED {ocpus} OCPU/{mem} GB on attempt {attempt}")
            break
        except oci.exceptions.ServiceError as e:
            log(f"attempt {attempt} {ocpus}/{mem}: {e.status} {e.code} {e.message[:80]}")
            if e.status != 429 and "capacity" not in e.message.lower() and e.status not in (500, 503):
                log("stopping: unexpected error"); sys.exit(2)
            time.sleep(180 if e.status == 429 else 120)
    else:
        continue
    break
inst = oci.wait_until(comp, comp.get_instance(inst.id), "lifecycle_state", "RUNNING", max_wait_seconds=900).data
vnic = comp.list_vnic_attachments(t, instance_id=inst.id).data[0]
ip = net.get_vnic(vnic.vnic_id).data.public_ip
open(OUT, "w").write(f"{ip}\n{inst.shape_config.ocpus} OCPU / {inst.shape_config.memory_in_gbs} GB\n{inst.id}\n")
log(f"RUNNING public IP {ip}")
