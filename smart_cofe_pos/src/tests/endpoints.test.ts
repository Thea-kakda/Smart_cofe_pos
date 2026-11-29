/**
 * Endpoint-map tests (node:test via `pnpm test`). Guards the paths the full-stack
 * wiring pass newly pointed at real Spring controllers, so a future refactor
 * cannot silently repoint them at a mock or a wrong namespace. Also asserts the
 * documented remaining gaps are genuinely absent from the map (no endpoint that
 * would pretend a capability exists).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { ENDPOINTS } from '../lib/api/endpoints';
import { KNOWN_BACKEND_GAPS } from '../lib/api/api-client';

describe('management order endpoints', () => {
  test('staff order search + detail live under /management/orders', () => {
    assert.equal(ENDPOINTS.ORDERS.LIST, '/api/v1/management/orders');
    assert.equal(ENDPOINTS.ORDERS.DETAIL_ADMIN('o-1'), '/api/v1/management/orders/o-1');
  });

  test('admin mutations are the explicit cancel/complete commands, not a PATCH', () => {
    assert.equal(ENDPOINTS.ORDERS.CANCEL('o-1'), '/api/v1/management/orders/o-1/cancel');
    assert.equal(ENDPOINTS.ORDERS.COMPLETE('o-1'), '/api/v1/management/orders/o-1/complete');
  });

  test('the customer order detail contract is unchanged', () => {
    assert.equal(ENDPOINTS.ORDERS.DETAIL('o-1'), '/api/v1/orders/o-1');
    assert.equal(ENDPOINTS.ORDERS.CREATE, '/api/v1/orders');
  });
});

describe('receipt, inventory and locale endpoints', () => {
  test('receipt re-print reads the §1.3 order receipt contract', () => {
    assert.equal(ENDPOINTS.RECEIPTS.FOR_ORDER('o-1'), '/api/v1/orders/o-1/receipt');
  });

  test('inventory adjustment + ledger live under the store scope', () => {
    assert.equal(ENDPOINTS.INVENTORY.ADJUSTMENTS('s-1'), '/api/v1/stores/s-1/inventory/adjustments');
    assert.equal(ENDPOINTS.INVENTORY.MOVEMENTS('s-1'), '/api/v1/stores/s-1/inventory/movements');
  });

  test('locale persists through the self-service profile update', () => {
    assert.equal(ENDPOINTS.AUTH.UPDATE_PROFILE, '/api/v1/users/me');
  });
});

describe('KNOWN_BACKEND_GAPS', () => {
  test('wired capabilities are no longer listed as gaps', () => {
    const joined = KNOWN_BACKEND_GAPS.join('\n');
    for (const wired of ['orderApi.listOrders', 'orderApi.updateStatus', 'receiptApi.getReceipt', 'inventoryApi.recordTransaction']) {
      assert.ok(!joined.includes(wired), `${wired} should have been wired and removed from the gap list`);
    }
  });

  test('genuine absent capabilities remain documented', () => {
    const joined = KNOWN_BACKEND_GAPS.join('\n');
    assert.ok(joined.includes('getProductionMetrics'));
    assert.ok(joined.includes('getTopSellingProducts'));
    assert.ok(joined.includes('updateItemStatus'));
  });
});
