# YAMILOOK iOS account-deletion requests

The Delete Account screen sends a signed-in customer’s request to a restricted queue. It gives the customer the processing estimate before confirmation and a receipt afterwards. The request endpoint never deletes an account or any associated data.

## Activate the queue

Apply the account-deletion migration and deploy the `request-account-deletion` Edge Function. Set the server-only `YAMILOOK_ACCOUNT_DELETION_PROCESSING_DAYS` to the approved processing time in calendar days once the privacy team is assigned to monitor the queue and send completion confirmations. Without the setting, the flow displays an unavailable state and accepts no new requests.

Test the flow on the deployed iPhone app with a dedicated test account. Confirm that repeating a request returns the same receipt and that an authorized operator can find the request. Keep test account processing separate from customer requests.

## Process a request

Authorized database operators can use the existing operations access to read pending requests:

```sql
select id, user_id, requested_at, processing_days
from public.account_deletion_requests
where completed_at is null
order by requested_at;
```

Use the receipt to track the request. Before erasing anything, verify the account and determine which data belongs to it across YAMILOOK services and linked identities. Apply the approved retention rules for records that must be kept, and revoke Sign in with Apple tokens where applicable. Confirm completion to the user using the approved privacy channel, then record the completion timestamp. The queue keeps its receipt when the auth user is removed and clears its pointer to that account. Apply the approved retention period to closed receipts.
