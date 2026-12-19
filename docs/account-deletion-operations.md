# YAMILOOK iOS account-deletion requests

The Delete Account screen sends a signed-in customer’s request to a restricted queue. It gives the customer the processing estimate before confirmation and a receipt afterwards. The request endpoint never deletes an account or any associated data.

## Activate the queue

Apply the account-deletion migration and deploy the `request-account-deletion` Edge Function. AFROFINTEK Operations monitors the restricted queue daily, including weekends. The deadline is seven calendar days after receipt. Escalate unresolved requests on day five. The contact mailbox is contacto@afrofintek.com. Keep personal data in the restricted system. Before erasure, identify the verified delivery channel for the completion notice. Send confirmation by email from the operations mailbox after completion. For accounts without email, arrange a verified alternative before losing access to the account. Never erase other products’ accounts based on a YAMILOOK request alone.

Test the flow on the deployed iPhone app with a dedicated test account. Confirm that repeating a request returns the same receipt and that an authorized operator can find the request. Keep test account processing separate from customer requests.

## Process a request

Authorized database operators can use the existing operations access to read pending requests:

```sql
select id, user_id, requested_at, requested_at + processing_days * interval '1 day' as due_at
from public.account_deletion_requests
where completed_at is null
order by requested_at;
```

Use the receipt to track the request. Before erasing anything, verify the account and determine which data belongs to it across YAMILOOK services and linked identities. Apply the approved retention rules for records that must be kept, and revoke Sign in with Apple tokens where applicable. Confirm completion to the user using the approved privacy channel, then record the completion timestamp. The queue keeps its receipt when the auth user is removed and clears its pointer to that account. Apply the approved retention period to closed receipts.
