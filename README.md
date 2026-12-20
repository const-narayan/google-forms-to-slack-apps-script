# Google Forms to Slack (Apps Script + Block Kit)

Send Google Forms submissions directly to Slack as clean **Block Kit cards** using Google Apps Script—no Zapier, Make, or third-party servers required.

![Slack Block Kit notification preview](./assets/slack-block-kit-preview.png)

## Features

- **Native Slack Block Kit formatting** (header, respondent email, submission timestamp, 2-column layout for short answers, full-width blocks for long answers)
- **Clickable Google Drive file links** for `File Upload` form questions
- **Optional field filtering** (`CONFIG.excludedFields`) to hide sensitive or noisy questions
- **Optional conditional routing** (`CONFIG.routingRules`) to send matching answers to different Slack Incoming Webhooks
- **Safe secret handling** via Apps Script `ScriptProperties` (webhook URLs are not hardcoded)
- **Built-in test helper** (`testSlackNotification()`) to verify your Slack webhook from the editor

---

## Setup (5 Minutes)

### 1. Create a Slack Incoming Webhook
1. Go to [api.slack.com/apps](https://api.slack.com/apps) and click **Create New App → From scratch**.
2. Open **Incoming Webhooks** in the left sidebar and toggle it **On**.
3. Click **Add New Webhook to Workspace**, pick your target Slack channel, and copy the webhook URL.

### 2. Add the Script to Your Google Form
1. Open your Google Form, click the **⋮ (More)** menu in the top-right, and select **Script editor**.
2. Replace the contents of `Code.gs` with [`Code.gs`](./Code.gs) from this repository and save.

### 3. Store Your Webhook URL in Script Properties
1. In the Apps Script editor, open **Project Settings** (gear icon).
2. Scroll to **Script Properties → Add script property**:
   - **Property:** `SLACK_WEBHOOK_URL`
   - **Value:** `https://hooks.slack.com/services/...`
3. *(Optional)* Run `testSlackNotification` from the editor toolbar to confirm a test card posts to your channel.

### 4. Add the `onFormSubmit` Trigger
1. Open **Triggers** (clock icon in the left sidebar) and click **+ Add Trigger**.
2. Configure:
   - **Choose which function to run:** `onFormSubmit`
   - **Select event source:** `From form`
   - **Select event type:** `On form submit`
3. Save and authorize the script permissions when prompted.

---

## Optional: Conditional Channel Routing

To route specific answers to a different Slack channel:

1. Create a second Incoming Webhook for the target channel and save it as a new Script Property (for example, `SLACK_WEBHOOK_URGENT`).
2. Add a rule in `CONFIG.routingRules` inside [`Code.gs`](./Code.gs):

```js
routingRules: [
  {
    question: "Urgency",
    operator: "equals", // "equals" | "contains" | "not_equals"
    value: "Critical",
    webhookProperty: "SLACK_WEBHOOK_URGENT",
  },
],
```

---

## Limitations of the DIY Apps Script Approach

- **Manual Slack App & Webhook URLs:** Each destination channel needs its own Incoming Webhook URL.
- **No teammate DM picker:** Routing to a specific person's Slack DM requires extra Slack Bot OAuth scopes and `users.lookupByEmail` API calls.
- **Per-form maintenance:** You need to copy and authorize the script for each new Google Form.

---

## No-Code Alternative

If you don't want to create Slack apps, manage Incoming Webhook URLs, or maintain Apps Script triggers across forms, check out **[SlackRoute](https://slackroute.app)**—a 1-click OAuth [Google Forms to Slack add-on on the Google Workspace Marketplace](https://workspace.google.com/marketplace/app/slack_notification_integration_for_googl/999987368326) that posts Block Kit cards, supports conditional channel & teammate DM routing, and includes a forever-free tier (100 notifications/month).

---

## License

[MIT](./LICENSE)
