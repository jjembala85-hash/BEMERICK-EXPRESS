# Shows whether the Oracle server exists, its state and public address.
import os
SECRETS = os.environ.get("BX_SECRETS", os.path.join(os.path.expanduser("~"), ".bx-secrets"))
import oci
cfg = oci.config.from_file(os.path.join(SECRETS, "oci", "config"))
t = cfg["tenancy"]
idn = oci.identity.IdentityClient(cfg); comp = oci.core.ComputeClient(cfg); net = oci.core.VirtualNetworkClient(cfg)
print("user:", idn.get_user(cfg["user"]).data.name)
print("ADs:", [a.name for a in idn.list_availability_domains(t).data])
print("compartments:", [(c.name, c.lifecycle_state) for c in idn.list_compartments(t).data])
for v in net.list_vcns(t).data: print("vcn", v.display_name, v.lifecycle_state, v.cidr_block)
for s in net.list_subnets(t).data: print("subnet", s.display_name, s.lifecycle_state, s.prohibit_public_ip_on_vnic, s.id[-12:])
for i in comp.list_instances(t).data: print("instance", i.display_name, i.lifecycle_state, i.shape)
imgs = comp.list_images(t, operating_system="Canonical Ubuntu", operating_system_version="24.04", shape="VM.Standard.A1.Flex", sort_by="TIMECREATED", sort_order="DESC").data
print("image:", imgs[0].display_name if imgs else None)
