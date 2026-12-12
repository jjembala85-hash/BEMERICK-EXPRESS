# Opens ports 22 (SSH), 80 and 443 (web) on the Oracle network.
import os
SECRETS = os.environ.get("BX_SECRETS", os.path.join(os.path.expanduser("~"), ".bx-secrets"))
import oci
cfg = oci.config.from_file(os.path.join(SECRETS, "oci", "config")); t = cfg["tenancy"]
net = oci.core.VirtualNetworkClient(cfg)
sub = [s for s in net.list_subnets(t).data if not s.prohibit_public_ip_on_vnic][0]
for sl_id in sub.security_list_ids:
    sl = net.get_security_list(sl_id).data
    rules = list(sl.ingress_security_rules)
    have = {(r.tcp_options.destination_port_range.min if r.tcp_options and r.tcp_options.destination_port_range else None) for r in rules if r.protocol == "6"}
    print(sl.display_name, "tcp ports open:", sorted(p for p in have if p))
    for port in (80, 443):
        if port not in have:
            rules.append(oci.core.models.IngressSecurityRule(protocol="6", source="0.0.0.0/0", description=f"web {port}",
                tcp_options=oci.core.models.TcpOptions(destination_port_range=oci.core.models.PortRange(min=port, max=port))))
    net.update_security_list(sl_id, oci.core.models.UpdateSecurityListDetails(ingress_security_rules=rules))
    sl = net.get_security_list(sl_id).data
    print("now:", sorted(r.tcp_options.destination_port_range.min for r in sl.ingress_security_rules if r.protocol == "6" and r.tcp_options and r.tcp_options.destination_port_range))
rt = net.get_route_table(sub.route_table_id).data
print("routes:", [(r.destination, r.network_entity_id.split('.')[1]) for r in rt.route_rules])
