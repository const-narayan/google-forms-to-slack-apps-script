/**
 * Google Forms -> Slack Block Kit Notifier (Google Apps Script)
 *
 * Setup:
 * 1. Open your Google Form -> ⋮ (More) -> Script editor.
 * 2. Paste this file into Code.gs and save.
 * 3. In Project Settings -> Script Properties, add:
 *    - SLACK_WEBHOOK_URL = https://hooks.slack.com/services/XXX/YYY/ZZZ
 * 4. Add an installable trigger:
 *    - Function: onFormSubmit
 *    - Event source: From form
 *    - Event type: On form submit
 */

/**
 * Optional configuration.
 * Leave ROUTING_RULES empty to send all submissions to SLACK_WEBHOOK_URL.
 */
const CONFIG = {
  // Question titles to omit from Slack messages (case-insensitive).
  excludedFields: [],

  // Optional conditional routing: first matching rule wins.
  // Each rule checks a question title and routes to a Script Property key
  // containing that channel's Slack Incoming Webhook URL.
  // Example:
  // { question: "Urgency", operator: "equals", value: "Critical", webhookProperty: "SLACK_WEBHOOK_URGENT" }
  routingRules: [],
};

/**
 * Installable trigger handler for Google Form submissions.
 * @param {GoogleAppsScript.Events.FormsOnFormSubmit} e
 */
function onFormSubmit(e) {
  if (!e || !e.response) {
    throw new Error("Run onFormSubmit via a Google Forms 'On form submit' trigger, or run testSlackNotification() to test.");
  }

  const form = e.source || FormApp.getActiveForm();
  const response = e.response;
  const itemResponses = response.getItemResponses();

  const webhookUrl = resolveWebhookUrl_(itemResponses);
  const payload = buildBlockKitPayload_(form, response, itemResponses);

  postToSlack_(webhookUrl, payload);
}

/**
 * Sends a sample Block Kit card so you can verify your webhook
 * directly from the Apps Script editor.
 */
function testSlackNotification() {
  const webhookUrl = PropertiesService.getScriptProperties().getProperty("SLACK_WEBHOOK_URL");
  if (!webhookUrl) {
    throw new Error("Missing SLACK_WEBHOOK_URL in Project Settings -> Script Properties.");
  }

  const payload = {
    text: "Test notification from Google Forms",
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "New Form Response: Sample Intake Form",
          emoji: true,
        },
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: "*Submitted by:* alex@example.com  •  *Status:* Webhook test",
          },
        ],
      },
      { type: "divider" },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: "*Name*\nAlex Rivera" },
          { type: "mrkdwn", text: "*Topic*\nBilling" },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "*Details*\nTesting Google Forms -> Slack Block Kit notifications via Apps Script.",
        },
      },
    ],
  };

  postToSlack_(webhookUrl, payload);
}

/**
 * Resolves the target Slack Webhook URL using CONFIG.routingRules or default SLACK_WEBHOOK_URL.
 * @param {GoogleAppsScript.Forms.ItemResponse[]} itemResponses
 * @returns {string}
 */
function resolveWebhookUrl_(itemResponses) {
  const props = PropertiesService.getScriptProperties();

  for (const rule of CONFIG.routingRules) {
    const match = itemResponses.find(
      (ir) => ir.getItem().getTitle().trim().toLowerCase() === rule.question.trim().toLowerCase()
    );
    if (!match) continue;

    const answer = formatAnswer_(match).toLowerCase();
    const target = String(rule.value || "").trim().toLowerCase();

    const hit =
      (rule.operator === "equals" && answer === target) ||
      (rule.operator === "contains" && answer.includes(target)) ||
      (rule.operator === "not_equals" && answer !== target);

    if (hit) {
      const ruleUrl = props.getProperty(rule.webhookProperty);
      if (ruleUrl) return ruleUrl;
      Logger.log(`Matched rule for "${rule.question}", but Script Property "${rule.webhookProperty}" is not set. Falling back to default.`);
    }
  }

  const defaultUrl = props.getProperty("SLACK_WEBHOOK_URL");
  if (!defaultUrl) {
    throw new Error("Missing SLACK_WEBHOOK_URL in Project Settings -> Script Properties.");
  }
  return defaultUrl;
}

/**
 * Builds a Slack Block Kit payload from a Google Form response.
 */
function buildBlockKitPayload_(form, response, itemResponses) {
  const formTitle = form.getTitle() || "Google Form";
  const email = response.getRespondentEmail();
  const timestamp = Utilities.formatDate(
    response.getTimestamp() || new Date(),
    Session.getScriptTimeZone() || "UTC",
    "MMM d, yyyy 'at' h:mm a z"
  );

  const metaParts = [];
  if (email) metaParts.push(`*From:* ${escapeMrkdwn_(email)}`);
  metaParts.push(`*Submitted:* ${timestamp}`);

  const blocks = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: truncate_(`New Response: ${formTitle}`, 150),
        emoji: true,
      },
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: metaParts.join("  •  "),
        },
      ],
    },
    { type: "divider" },
  ];

  const excluded = new Set(CONFIG.excludedFields.map((f) => f.trim().toLowerCase()));
  let shortFieldBuffer = [];

  const flushShortFields = () => {
    if (shortFieldBuffer.length === 0) return;
    // Slack allows max 10 fields per section block.
    for (let i = 0; i < shortFieldBuffer.length; i += 10) {
      blocks.push({
        type: "section",
        fields: shortFieldBuffer.slice(i, i + 10),
      });
    }
    shortFieldBuffer = [];
  };

  for (const itemResponse of itemResponses) {
    const title = itemResponse.getItem().getTitle().trim();
    if (excluded.has(title.toLowerCase())) continue;

    const answer = formatAnswer_(itemResponse);
    if (!answer) continue;

    const formattedField = `*${escapeMrkdwn_(title)}*\n${answer}`;
    const isFileUpload = itemResponse.getItem().getType() === FormApp.ItemType.FILE_UPLOAD;

    if (!isFileUpload && answer.length <= 60 && !answer.includes("\n")) {
      shortFieldBuffer.push({
        type: "mrkdwn",
        text: truncate_(formattedField, 2000),
      });
    } else {
      flushShortFields();
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: truncate_(formattedField, 3000),
        },
      });
    }
  }

  flushShortFields();

  const summaryUrl = form.getSummaryUrl();
  if (summaryUrl) {
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          text: {
            type: "plain_text",
            text: "View responses",
            emoji: true,
          },
          url: summaryUrl,
        },
      ],
    });
  }

  return {
    text: `New response on ${formTitle}`,
    blocks: blocks.slice(0, 50), // Slack limit: 50 blocks per message
  };
}

/**
 * Formats an ItemResponse into Slack mrkdwn, including clickable Drive links for file uploads.
 */
function formatAnswer_(itemResponse) {
  const type = itemResponse.getItem().getType();
  const raw = itemResponse.getResponse();

  if (raw === null || raw === undefined) return "";

  if (type === FormApp.ItemType.FILE_UPLOAD && Array.isArray(raw)) {
    return raw
      .map((fileId, idx) => `<https://drive.google.com/open?id=${fileId}|Open file ${idx + 1}>`)
      .join("  •  ");
  }

  if (Array.isArray(raw)) {
    return raw
      .map((val) => (Array.isArray(val) ? val.join(", ") : String(val)))
      .filter(Boolean)
      .map(escapeMrkdwn_)
      .join(", ");
  }

  return escapeMrkdwn_(String(raw).trim());
}

/**
 * Posts JSON payload to a Slack Incoming Webhook URL.
 */
function postToSlack_(webhookUrl, payload) {
  const res = UrlFetchApp.fetch(webhookUrl, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error(`Slack webhook failed (${code}): ${res.getContentText()}`);
  }
}

function escapeMrkdwn_(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function truncate_(text, maxLen) {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + "…";
}
