import { test } from "node:test";
import assert from "node:assert/strict";
import { buildVerifiedReportPdf } from "../src/routes/payment.js";

const attestation = {
  ledger_root_hash: "a".repeat(64),
  attestation_payload: '{"fixture":"report-notice"}',
  server_signature: "fixture-signature",
  signature_algorithm: "ECDSA_P256_SHA256_P1363",
  verification_key_url: "https://example.test/.well-known/verification-key.json",
  issued_at: "2026-12-03T12:00:00.000Z",
  scope_description: "All active account devices",
  device_fingerprint: "fixture-device-001",
  vt_id: "fixture-vt-001",
  verify_url: "https://example.test/verify/fixture-vt-001",
  window_start: "2026-11-03T00:00:00.000Z",
  window_end: "2026-12-03T00:00:00.000Z",
  entry_count: 1,
  status: "VALID",
  entries: [{
    entry_hash: "b".repeat(64),
    entry_id: "fixture-entry-001",
    device_identity: "fixture-device-001",
    confirmed_at: "2026-12-01T12:00:00.000Z",
    evidence_level: "server_attested",
    payload: {
      id: "fixture-entry-001",
      transaction_type: "sale",
      amount_minor: 12500,
      currency: "NGN",
      label: "Fixture sale",
      signature: "fixture-entry-signature"
    }
  }]
};

function readUncompressedPdfText(pdf) {
  const decodeHex = (_, hex) => Buffer.from(hex, "hex").toString("latin1");
  return pdf.toString("latin1")
    .replace(/\[([^\]]*)\]\s*TJ/gs, (_, glyphs) => glyphs
      .replace(/(?<=\s)-?\d+(?:\.\d+)?(?=\s)/g, "")
      .replace(/\s+/g, "")
      .replace(/<([0-9a-f]+)>/gi, decodeHex)
    )
    .replace(/<([0-9a-f]+)>/gi, decodeHex)
    .replace(/\s+/g, " ");
}

test("Verified Report omits the restrictive notice", async () => {
  const pdf = await buildVerifiedReportPdf({
    attestation,
    businessName: "Fixture Business",
    phoneNumber: "+15551234567",
    email: "fixture@example.test",
    tier: "free",
    windowDays: 30,
    amountKobo: 0,
    keyRotationEvents: 0,
    pdfOptions: { uncompressed: true }
  });
  const text = readUncompressedPdfText(pdf);

  for (const forbidden of [
    "Unauthorized reproduction",
    "Protected under",
    "63/987,858",
    "Provisional Application",
    "Temporal Attestation System"
  ]) {
    assert.equal(text.includes(forbidden), false, `unexpected PDF text: ${forbidden}`);
  }
  assert.equal(text.includes("Konfirmata Verified Report"), true);
  assert.equal(text.includes("Page 1 of"), true);
});

test("Verified Report ledger summarizes classified activity", async () => {
  const entries = [
    ["sale", 250000, "2026-12-01T12:00:00.000Z"],
    ["purchase", 90000, "2026-12-01T13:00:00.000Z"],
    ["payment", 40000, "2026-12-02T12:00:00.000Z"],
    ["sale", 120000, "2026-12-02T13:00:00.000Z"],
    ["sale", 60000, "2026-12-03T12:00:00.000Z"]
  ].map(([transaction_type, amount_minor, confirmed_at], index) => ({
    entry_hash: String(index + 1).repeat(64),
    entry_id: `ledger-entry-${index + 1}`,
    device_identity: "fixture-device-001",
    confirmed_at,
    evidence_level: "server_attested",
    payload: {
      id: `ledger-entry-${index + 1}`,
      transaction_type,
      amount_minor,
      currency: "USD",
      label: `Fixture ${transaction_type}`,
      signature: "fixture-entry-signature"
    }
  }));
  const pdf = await buildVerifiedReportPdf({
    attestation: { ...attestation, entries, entry_count: entries.length },
    businessName: "Fixture Business",
    phoneNumber: "+15551234567",
    email: "fixture@example.test",
    tier: "free",
    windowDays: 30,
    amountKobo: 0,
    keyRotationEvents: 0,
    pdfOptions: { uncompressed: true }
  });
  const text = readUncompressedPdfText(pdf);

  assert.equal(text.includes("Recorded Inflows"), true);
  assert.equal(text.includes("Recorded Outflows"), true);
  assert.equal(text.includes("Net Recorded Activity"), true);
  assert.equal(text.includes("USD 3,000.00"), true);
  assert.equal(text.includes("TOTAL RECORDED AMOUNT"), false);
});
