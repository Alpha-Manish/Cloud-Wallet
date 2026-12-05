import { routeRequest } from './router.js';

/**
 * AWS Lambda handler for Amazon API Gateway HTTP API (Payload v2.0).
 * Function name: cloudwallet-api
 */
export async function handler(event) {
  const method = event?.requestContext?.http?.method || event?.httpMethod || 'GET';
  const rawPath = event?.rawPath || event?.path || '/';
  const stage = event?.requestContext?.stage;
  const path = stage && stage !== '$default' && rawPath.startsWith(`/${stage}/`)
    ? rawPath.slice(stage.length + 1)
    : rawPath;

  const query = event?.queryStringParameters || {};
  const headers = event?.headers || {};
  const rawBody = event?.isBase64Encoded && event?.body
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event?.body;

  return routeRequest({
    method,
    path,
    query,
    headers,
    rawBody,
    event,
  });
}
