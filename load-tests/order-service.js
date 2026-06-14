import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8081';

const errorRate = new Rate('errors');
const orderLatency = new Trend('order_latency', true);

export const options = {
  stages: [
    { duration: '30s', target: 10  },  // Ramp up
    { duration: '60s', target: 50  },  // Sustained load
    { duration: '30s', target: 100 },  // Spike
    { duration: '30s', target: 0   },  // Ramp down
  ],
  thresholds: {
    http_req_duration:    ['p(99)<100', 'p(95)<50'],  // P99 < 100ms, P95 < 50ms
    http_req_failed:      ['rate<0.001'],              // < 0.1% errors
    errors:               ['rate<0.001'],
    order_latency:        ['p(99)<100'],
  },
};

export default function () {
  // Health check
  const healthResp = http.get(`${BASE_URL}/health`);
  check(healthResp, {
    'health status 200': (r) => r.status === 200,
    'health body ok': (r) => JSON.parse(r.body).status === 'healthy',
  });

  // Submit order
  const orderPayload = JSON.stringify({
    symbol: 'EURUSD',
    side: 'BUY',
    quantity: 100000,
    order_type: 'MARKET',
    trader_id: `trader-${__VU}`,
  });

  const orderStart = Date.now();
  const orderResp = http.post(`${BASE_URL}/api/orders`, orderPayload, {
    headers: { 'Content-Type': 'application/json' },
    timeout: '500ms',
  });
  orderLatency.add(Date.now() - orderStart);

  const orderOk = check(orderResp, {
    'order accepted 200': (r) => r.status === 200,
    'order has id': (r) => {
      try { return JSON.parse(r.body).order_id !== undefined; }
      catch { return false; }
    },
  });

  errorRate.add(!orderOk);
  sleep(0.1);
}

export function handleSummary(data) {
  console.log(`\n=== Load Test Summary ===`);
  console.log(`P99 latency: ${data.metrics.http_req_duration.values['p(99)'].toFixed(0)}ms`);
  console.log(`Error rate:  ${(data.metrics.http_req_failed.values.rate * 100).toFixed(3)}%`);
  console.log(`Requests:    ${data.metrics.http_reqs.values.count}`);

  const passed = data.metrics.http_req_duration.values['p(99)'] < 100
              && data.metrics.http_req_failed.values.rate < 0.001;

  console.log(`Result: ${passed ? '✓ PASSED' : '✗ FAILED'}`);
  return {};
}
