# Shows the Oracle budget (US$1 alert) and what has been spent.
import os
SECRETS = os.environ.get("BX_SECRETS", os.path.join(os.path.expanduser("~"), ".bx-secrets"))
import oci, os
cfg = oci.config.from_file(os.path.join(SECRETS, "oci", "config"))
b = oci.budget.BudgetClient(cfg)
for x in b.list_budgets(compartment_id=cfg["tenancy"], target_type="ALL").data:
  print(x.display_name, x.amount, x.reset_period, x.lifecycle_state, "spent:", x.actual_spend, "forecast:", x.forecasted_spend)
  for r in b.list_alert_rules(budget_id=x.id).data:
    print("  rule:", r.display_name, r.type, r.threshold, r.threshold_type, "recipients set:", bool(r.recipients))
