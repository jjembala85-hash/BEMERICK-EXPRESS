# Shows the Oracle account type (FREE_TRIAL or Pay As You Go).
import os
SECRETS = os.environ.get("BX_SECRETS", os.path.join(os.path.expanduser("~"), ".bx-secrets"))
import oci, os
cfg = oci.config.from_file(os.path.join(SECRETS, "oci", "config"))
t = cfg["tenancy"]
for name, fn in [
  ("onesubscription", lambda: oci.onesubscription.SubscriptionClient(cfg).list_subscriptions(compartment_id=t, plan_number=None) ),
]:
  try:
    r = fn(); print(name, r.data)
  except Exception as e: print(name, "ERR", str(e)[:300])
try:
  c = oci.osub_organization_subscription.OrganizationSubscriptionClient(cfg)
  r = c.list_organization_subscriptions(compartment_id=t, subscription_ids="x")
  print(r.data)
except Exception as e: print("orgsub ERR", str(e)[:300])
try:
  c = oci.tenant_manager_control_plane.SubscriptionClient(cfg)
  r = c.list_subscriptions(compartment_id=t)
  for s in r.data.items: print("tmcp", getattr(s,'subscription_tier',None), getattr(s,'is_classic_subscription',None), getattr(s,'lifecycle_state',None), getattr(s,'payment_model',None))
except Exception as e: print("tmcp ERR", str(e)[:300])
