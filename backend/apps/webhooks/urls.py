from django.urls import include, path, re_path
from rest_framework.routers import DefaultRouter
from apps.webhooks.views import PublicWebhookReceiverView, WebhookEndpointViewSet

router = DefaultRouter()
router.register("webhooks", WebhookEndpointViewSet, basename="webhooks")

urlpatterns = [
    # Match wh_-prefixed public IDs explicitly so UUID CRUD routes (/webhooks/{uuid}/) never collide
    re_path(
        r"^webhooks/(?P<public_webhook_id>wh_[A-Za-z0-9_\-]+)/$",
        PublicWebhookReceiverView.as_view(),
        name="public-webhook-receive",
    ),
    path("", include(router.urls)),
]
