import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
process.env.JWT_SECRET ||= 'test-only-secret-never-use-in-deployment';
const { canonicalVnpay, checkoutSandbox, signVnpay, verifyVnpay, vnpayDate, callbackStatus } =
  await import('../dist/payments.js');

const cfg = {
  mode: 'vnpay-sandbox',
  merchant: 'TESTDEMO',
  secret: 'test-only-sandbox-secret-long',
  returnUrl: 'https://example.test/api/payments/vnpay/return',
};
const callback = {
  vnp_TmnCode: cfg.merchant,
  vnp_TxnRef: 'V17Xabcdef1',
  vnp_Amount: '15000000',
  vnp_ResponseCode: '00',
  vnp_TransactionStatus: '00',
  vnp_TransactionNo: '123945',
  vnp_OrderInfo: 'Thanh toan lich hoc 17',
};
const signed = (input = callback) =>
  canonicalVnpay(input) + '&vnp_SecureHash=' + signVnpay(input, cfg.secret);

test('VNPAY: trường dữ liệu được sắp xếp, ký HMAC-SHA512, chỉ sinh URL Sandbox', () => {
  const fields = { vnp_B: 'a b ~ !', vnp_SecureHash: 'ignored', vnp_A: '100%+', x: 'ignored' };
  const expected = 'vnp_A=100%25%2B&vnp_B=a+b+%7E+%21';
  assert.equal(canonicalVnpay(fields), expected);
  assert.equal(
    signVnpay(fields, cfg.secret),
    createHmac('sha512', cfg.secret).update(expected).digest('hex'),
  );
  const startedAt = Date.UTC(2026, 11, 9, 17, 0);
  const expiresAt = startedAt + 15 * 60 * 1000;
  assert.equal(vnpayDate(startedAt), '20261210000000');
  const url = new URL(
    checkoutSandbox(
      cfg,
      { reference: 'V17Xabcdef1', bookingId: 17, amount: 150000, startedAt, expiresAt },
      '::ffff:192.0.2.7',
    ),
  );
  assert.equal(url.origin, 'https://sandbox.vnpayment.vn');
  assert.equal(url.pathname, '/paymentv2/vpcpay.html');
  assert.equal(url.searchParams.get('vnp_Amount'), '15000000');
  assert.equal(url.searchParams.get('vnp_IpAddr'), '192.0.2.7');
  assert.equal(url.searchParams.get('vnp_ExpireDate'), '20261210001500');
  const { vnp_SecureHash, ...entries } = Object.fromEntries(url.searchParams);
  assert.equal(vnp_SecureHash, signVnpay(entries, cfg.secret));
});

test('VNPAY: chặn chữ ký sai, số tiền sửa, mã cửa hàng khác và tham số lặp', () => {
  const correct = verifyVnpay(signed(), cfg);
  assert.equal(correct?.amountMinor, 15000000);
  assert.equal(callbackStatus(correct), 'paid');
  assert.equal(verifyVnpay(signed().replace('15000000', '14000000'), cfg), null);
  assert.equal(verifyVnpay(signed({ ...callback, vnp_TmnCode: 'BADSTORE' }), cfg), null);
  assert.equal(verifyVnpay(signed() + '&vnp_Amount=15000000', cfg), null);
  assert.equal(verifyVnpay(signed({ ...callback, vnp_CurrCode: 'USD' }), cfg), null);
  assert.equal(verifyVnpay('z'.repeat(8193), cfg), null);
});

test('VNPAY: chờ khi kết quả chưa rõ; không xác nhận chỉ từ ResponseCode=00', () => {
  const parse = (overrides) => verifyVnpay(signed({ ...callback, ...overrides }), cfg);
  assert.equal(callbackStatus(parse({ vnp_TransactionStatus: '01' })), null);
  assert.equal(callbackStatus(parse({ vnp_TransactionNo: '0' })), null);
  assert.equal(
    callbackStatus(parse({ vnp_ResponseCode: '24', vnp_TransactionStatus: '02' })),
    'cancelled',
  );
  assert.equal(
    callbackStatus(parse({ vnp_ResponseCode: '11', vnp_TransactionStatus: '02' })),
    'failed',
  );
  assert.equal(
    callbackStatus(parse({ vnp_ResponseCode: '11', vnp_TransactionStatus: '04' })),
    null,
  );
});
