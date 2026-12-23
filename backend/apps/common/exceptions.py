from rest_framework.response import Response
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return Response({"detail": str(exc)}, status=500)
    if isinstance(response.data, dict) and "detail" not in response.data:
        return Response({"detail": "Validation failed.", "errors": response.data}, status=response.status_code)
    return response
