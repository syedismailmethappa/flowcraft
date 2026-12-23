from django.urls import re_path
from apps.executions.consumers import ExecutionConsumer

websocket_urlpatterns = [
    re_path(r"^ws/executions/(?P<execution_id>[0-9a-f-]+)/$", ExecutionConsumer.as_asgi()),
]
