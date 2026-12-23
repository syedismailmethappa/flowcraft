from django.core.management.base import BaseCommand
from apps.templates.models import WorkflowTemplate

TEMPLATES_DATA = [
    {
        "slug": "ai-customer-support-email",
        "name": "AI Customer Support Email",
        "category": "AI & Support",
        "difficulty": "Intermediate",
        "description": "Classify incoming support webhooks with Gemini AI, save tickets, and reply via Gmail OAuth2.",
        "tags": ["Gemini AI", "Webhook", "Gmail"],
        "required_credentials": ["gemini_api_key", "gmail_oauth2"],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Support Webhook", "nodeType": "webhook_trigger", "config": {"http_method": "POST", "mode": "test"}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 160}, "data": {"label": "Draft Reply", "nodeType": "gemini_ai", "config": {"model": "gemini-helium", "prompt": "Reply to: {{nodes.n1.output.message}}"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 620, "y": 160}, "data": {"label": "Save Ticket", "nodeType": "save_record", "config": {"collection": "support_tickets", "record": {"reply": "{{nodes.n2.output.text}}"}}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 900, "y": 160}, "data": {"label": "Send Gmail", "nodeType": "gmail_send", "config": {"to": "{{nodes.n1.output.email}}", "subject": "Re: Support Request", "body": "{{nodes.n2.output.text}}"}}},
        ],
        "edges": [
            {"id": "e1-2", "source": "n1", "target": "n2"},
            {"id": "e2-3", "source": "n2", "target": "n3"},
            {"id": "e3-4", "source": "n3", "target": "n4"},
        ],
    },
    {
        "slug": "contact-form-automation",
        "name": "Contact Form Automation",
        "category": "Lead Ops",
        "difficulty": "Beginner",
        "description": "Validate contact form payloads, store them, and notify via console email.",
        "tags": ["Webhook", "Validation", "Email"],
        "required_credentials": [],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Form Webhook", "nodeType": "webhook_trigger", "config": {}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 160}, "data": {"label": "Validate Fields", "nodeType": "data_validator", "config": {"required_fields": "name, email, message"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 620, "y": 160}, "data": {"label": "Save Contact", "nodeType": "save_record", "config": {"collection": "contacts", "record": {"email": "{{nodes.n1.output.email}}"}}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 900, "y": 160}, "data": {"label": "Notify Team", "nodeType": "console_email", "config": {"to": "team@example.local", "subject": "New Contact", "body": "{{nodes.n1.output.message}}"}}},
        ],
        "edges": [
            {"id": "e1-2", "source": "n1", "target": "n2"},
            {"id": "e2-3", "source": "n2", "target": "n3"},
            {"id": "e3-4", "source": "n3", "target": "n4"},
        ],
    },
    {
        "slug": "ai-text-summarizer",
        "name": "AI Text Summarizer",
        "category": "AI & Support",
        "difficulty": "Beginner",
        "description": "Summarize long text into bullet points and log output.",
        "tags": ["Gemini AI", "Summary"],
        "required_credentials": ["gemini_api_key"],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 80, "y": 160}, "data": {"label": "Manual Trigger", "nodeType": "manual_trigger", "config": {"sample_payload": {"text": "Paste notes here"}}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 360, "y": 160}, "data": {"label": "Summarize", "nodeType": "text_summarizer", "config": {"text": "{{input.text}}", "style": "bullets"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 640, "y": 160}, "data": {"label": "Log Summary", "nodeType": "log_output", "config": {"label": "summary", "message": "{{nodes.n2.output.text}}"}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}],
    },
    {
        "slug": "website-lead-collection",
        "name": "Website Lead Collection",
        "category": "Lead Ops",
        "difficulty": "Beginner",
        "description": "Enrich incoming leads with UUID and IST timestamp before saving.",
        "tags": ["Webhook", "Data", "Storage"],
        "required_credentials": [],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Lead Webhook", "nodeType": "webhook_trigger", "config": {}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 330, "y": 160}, "data": {"label": "Generate UUID", "nodeType": "generate_uuid", "config": {"field_name": "lead_id"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 600, "y": 160}, "data": {"label": "Stamp Time", "nodeType": "date_time", "config": {"timezone": "Asia/Kolkata"}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 870, "y": 160}, "data": {"label": "Store Lead", "nodeType": "save_record", "config": {"collection": "leads", "record": {"lead_id": "{{nodes.n2.output.lead_id}}"}}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}, {"id": "e3-4", "source": "n3", "target": "n4"}],
    },
    {
        "slug": "daily-report-generator",
        "name": "Daily Report Generator",
        "category": "Scheduling",
        "difficulty": "Intermediate",
        "description": "Read saved leads daily, summarize with Gemini, and send console email digest.",
        "tags": ["Schedule", "Database", "Gemini AI"],
        "required_credentials": ["gemini_api_key"],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Daily 9 AM IST", "nodeType": "schedule_trigger", "config": {"cron_expression": "0 9 * * *", "timezone": "Asia/Kolkata"}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 160}, "data": {"label": "Read Leads", "nodeType": "read_records", "config": {"collection": "leads", "limit": 25}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 620, "y": 160}, "data": {"label": "Generate Report", "nodeType": "text_generator", "config": {"instructions": "Summarize {{nodes.n2.output.records}}"}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 900, "y": 160}, "data": {"label": "Email Digest", "nodeType": "console_email", "config": {"to": "ops@example.local", "subject": "Daily Digest", "body": "{{nodes.n3.output.text}}"}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}, {"id": "e3-4", "source": "n3", "target": "n4"}],
    },
    {
        "slug": "http-api-data-processing",
        "name": "HTTP API Data Processing",
        "category": "Integrations",
        "difficulty": "Beginner",
        "description": "Fetch JSON from an external REST endpoint with SSRF checks and transform it.",
        "tags": ["HTTP", "JSON"],
        "required_credentials": [],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Manual Trigger", "nodeType": "manual_trigger", "config": {}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 160}, "data": {"label": "GET API", "nodeType": "http_get", "config": {"url": "https://httpbin.org/json"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 620, "y": 160}, "data": {"label": "Log Result", "nodeType": "log_output", "config": {"label": "http_data", "message": "{{nodes.n2.output.body}}"}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}],
    },
    {
        "slug": "json-data-transformation",
        "name": "JSON Data Transformation",
        "category": "Data & Logic",
        "difficulty": "Beginner",
        "description": "Zero-key local test workflow: set fields, reshape JSON, and log output.",
        "tags": ["No Key Required", "JSON"],
        "required_credentials": [],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Manual Trigger", "nodeType": "manual_trigger", "config": {}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 160}, "data": {"label": "Set Fields", "nodeType": "set_fields", "config": {"fields": {"first": "Ada", "last": "Lovelace"}}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 620, "y": 160}, "data": {"label": "JSON Transform", "nodeType": "json_transform", "config": {"mapping": {"full_name": "{{nodes.n2.output.first}} {{nodes.n2.output.last}}"}}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 900, "y": 160}, "data": {"label": "Log Output", "nodeType": "log_output", "config": {"label": "transformed", "message": "{{nodes.n3.output}}"}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}, {"id": "e3-4", "source": "n3", "target": "n4"}],
    },
    {
        "slug": "conditional-email-notification",
        "name": "Conditional Email Notification",
        "category": "Data & Logic",
        "difficulty": "Beginner",
        "description": "Branch on priority using If/Else and notify only when priority equals high.",
        "tags": ["No Key Required", "If/Else", "Email"],
        "required_credentials": [],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 170}, "data": {"label": "Manual Trigger", "nodeType": "manual_trigger", "config": {"sample_payload": {"priority": "high", "email": "ops@example.local"}}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 330, "y": 170}, "data": {"label": "Check Priority", "nodeType": "if_else", "config": {"left": "{{input.priority}}", "operator": "equals", "right": "high"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 640, "y": 80}, "data": {"label": "Urgent Email", "nodeType": "console_email", "config": {"to": "{{input.email}}", "subject": "Urgent Alert", "body": "High priority item"}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 640, "y": 270}, "data": {"label": "Log Normal", "nodeType": "log_output", "config": {"label": "normal", "message": "Standard priority"}}},
        ],
        "edges": [
            {"id": "e1-2", "source": "n1", "target": "n2"},
            {"id": "e2-3", "source": "n2", "sourceHandle": "true", "target": "n3"},
            {"id": "e2-4", "source": "n2", "sourceHandle": "false", "target": "n4"},
        ],
    },
    {
        "slug": "customer-feedback-classification",
        "name": "Customer Feedback Classification",
        "category": "AI & Support",
        "difficulty": "Intermediate",
        "description": "Classify topic and sentiment in parallel, merge, and store results.",
        "tags": ["Gemini AI", "Sentiment"],
        "required_credentials": ["gemini_api_key"],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Webhook", "nodeType": "webhook_trigger", "config": {}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 80}, "data": {"label": "Classify", "nodeType": "text_classifier", "config": {"text": "{{nodes.n1.output.feedback}}", "categories": "bug, feature, pricing, praise"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 340, "y": 250}, "data": {"label": "Sentiment", "nodeType": "sentiment_analysis", "config": {"text": "{{nodes.n1.output.feedback}}"}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 640, "y": 160}, "data": {"label": "Merge", "nodeType": "merge_node", "config": {"strategy": "combine"}}},
            {"id": "n5", "type": "flowcraftNode", "position": {"x": 900, "y": 160}, "data": {"label": "Save Feedback", "nodeType": "save_record", "config": {"collection": "feedback", "record": {"result": "{{nodes.n4.output}}"}}}},
        ],
        "edges": [
            {"id": "e1-2", "source": "n1", "target": "n2"},
            {"id": "e1-3", "source": "n1", "target": "n3"},
            {"id": "e2-4", "source": "n2", "target": "n4"},
            {"id": "e3-4", "source": "n3", "target": "n4"},
            {"id": "e4-5", "source": "n4", "target": "n5"},
        ],
    },
    {
        "slug": "scheduled-reminder",
        "name": "Scheduled Reminder",
        "category": "Scheduling",
        "difficulty": "Beginner",
        "description": "Every-minute local Celery Beat test reminder.",
        "tags": ["No Key Required", "Schedule"],
        "required_credentials": [],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 80, "y": 160}, "data": {"label": "Every Minute", "nodeType": "schedule_trigger", "config": {"cron_expression": "*/1 * * * *", "timezone": "Asia/Kolkata"}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 360, "y": 160}, "data": {"label": "Set Reminder", "nodeType": "set_fields", "config": {"fields": {"reminder": "Check queued workflows"}}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 640, "y": 160}, "data": {"label": "Log Output", "nodeType": "log_output", "config": {"label": "reminder", "message": "{{nodes.n2.output.reminder}}"}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}],
    },
    {
        "slug": "webhook-data-logger",
        "name": "Webhook Data Logger",
        "category": "Integrations",
        "difficulty": "Beginner",
        "description": "Parse incoming webhook JSON, save to isolated collection, and log.",
        "tags": ["No Key Required", "Webhook", "Storage"],
        "required_credentials": [],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Webhook", "nodeType": "webhook_trigger", "config": {}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 160}, "data": {"label": "JSON Parser", "nodeType": "json_parser", "config": {"raw_json": "{{input}}"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 620, "y": 160}, "data": {"label": "Save Record", "nodeType": "save_record", "config": {"collection": "webhook_events", "record": {"event": "{{nodes.n2.output}}"}}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 900, "y": 160}, "data": {"label": "Log Output", "nodeType": "log_output", "config": {"label": "webhook_logged", "message": "{{nodes.n3.output}}"}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}, {"id": "e3-4", "source": "n3", "target": "n4"}],
    },
    {
        "slug": "ai-content-generator",
        "name": "AI Content Generator",
        "category": "AI & Support",
        "difficulty": "Intermediate",
        "description": "Generate structured JSON drafts using Gemini and persist for review.",
        "tags": ["Gemini AI", "Content"],
        "required_credentials": ["gemini_api_key"],
        "nodes": [
            {"id": "n1", "type": "flowcraftNode", "position": {"x": 60, "y": 160}, "data": {"label": "Manual Trigger", "nodeType": "manual_trigger", "config": {"sample_payload": {"topic": "Release highlights"}}}},
            {"id": "n2", "type": "flowcraftNode", "position": {"x": 340, "y": 160}, "data": {"label": "Structured JSON", "nodeType": "structured_json", "config": {"prompt": "Draft release notes for {{input.topic}}", "schema": "{\"type\":\"object\",\"properties\":{\"title\":{\"type\":\"string\"}}}"}}},
            {"id": "n3", "type": "flowcraftNode", "position": {"x": 620, "y": 160}, "data": {"label": "Save Draft", "nodeType": "save_record", "config": {"collection": "content_drafts", "record": {"draft": "{{nodes.n2.output}}"}}}},
            {"id": "n4", "type": "flowcraftNode", "position": {"x": 900, "y": 160}, "data": {"label": "Log Output", "nodeType": "log_output", "config": {"label": "draft", "message": "{{nodes.n2.output}}"}}},
        ],
        "edges": [{"id": "e1-2", "source": "n1", "target": "n2"}, {"id": "e2-3", "source": "n2", "target": "n3"}, {"id": "e3-4", "source": "n3", "target": "n4"}],
    },
]


class Command(BaseCommand):
    help = "Seed the 12 built-in FlowCraft AI workflow templates."

    def handle(self, *args, **options):
        created = 0
        for item in TEMPLATES_DATA:
            _, was_created = WorkflowTemplate.objects.update_or_create(
                slug=item["slug"], defaults=item
            )
            if was_created:
                created += 1
        self.stdout.write(self.style.SUCCESS(f"Seeded {len(TEMPLATES_DATA)} templates ({created} newly created)."))
