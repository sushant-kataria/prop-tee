# WhatsApp reminders on promised pay dates

Two parts:

1. **One tap, works now.** On the dashboard's *Promised payments* card every tenant has a WhatsApp
   button (it says **Remind** on the day they promised, or once they're late). It opens WhatsApp
   on the owner's phone with the reminder already written; the owner presses Send.
2. **Automatic.** The `rent-reminders` edge function sends the same reminder by itself every
   morning at 9:30 AM IST through Meta's WhatsApp Cloud API. It does nothing until it is turned
   on (step 6 below), and sends at most one reminder per tenant per promised date.

## Reminder text

The one-tap button and the template say the same thing:

```
Hi {{1}}, a quick reminder from Ashirwad PG. You had said you would pay your rent today.

Room: {{2}}
Rent due: ₹{{3}} ({{4}})

If you pay online, please send me the payment screenshot here. If you pay in cash, just send me a message once you have paid.

Thanks,
Sushant
```

`{{1}}` first name, `{{2}}` room, `{{3}}` amount owed (all months), `{{4}}` months owed, e.g.
`Nov 2026 + Dec 2026`. The one-tap text lives in `lib/rentReminder.ts`; keep the two in step.

## Setup for automatic sending (owner only)

1. **Number:** to send from the PG's existing number, that number must be on the
   *WhatsApp Business* app (2.24.17 or later) and joined to the Cloud API with "coexistence"
   during signup, so chats and replies stay in the app. Otherwise use a new number that is not on
   any WhatsApp app.
2. **Meta Business portfolio + WhatsApp Business Account**, with a payment method added in INR.
3. **Template:** create a *Utility* template named `promised_rent_reminder`, language English
   (`en`), with the text above and sample values. Wait for approval.
4. **Access token:** a permanent System User token with `whatsapp_business_messaging`, and the
   number's Phone Number ID.
5. **Supabase function secrets** (project Pg-app → Edge Functions → Secrets):
   `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `REMINDERS_CRON_SECRET` (any long random
   string), optional `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_GRAPH_VERSION`.
6. Apply `migrations/20261207090000_reminder_log.sql`, deploy `rent-reminders` (no JWT check, it
   checks `x-cron-secret`), run a dry run (`{"dry_run": true}`), then set
   `WHATSAPP_REMINDERS_ENABLED=true` and run `whatsapp_reminders_cron.sql` once.

To stop: set `WHATSAPP_REMINDERS_ENABLED` to `false`, or `select cron.unschedule('rent-reminders-daily');`.
