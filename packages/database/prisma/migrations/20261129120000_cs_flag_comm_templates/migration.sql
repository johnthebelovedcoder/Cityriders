-- Add csFlag to packages for CS follow-up workflow
ALTER TABLE "packages" ADD COLUMN IF NOT EXISTS "csFlag" BOOLEAN NOT NULL DEFAULT FALSE;

-- Add communicationTemplates column to system_settings
ALTER TABLE "system_settings" ADD COLUMN IF NOT EXISTS "communicationTemplates" JSONB;

-- Seed default communication templates
UPDATE "system_settings"
SET "communicationTemplates" = '[
  {"id":"ORDER_RECEIVED","event":"ORDER_RECEIVED","label":"Order Received","subject":"Your CityRider order has been received — {{trackingNumber}}","body":"Hi {{customerName}},\n\nWe have received your package ({{trackingNumber}}) and it is now being processed.\n\nYou can track your shipment anytime at https://cityrider.app/track/{{trackingNumber}}.\n\nThank you for choosing CityRider."},
  {"id":"DELIVERY_COMPLETED","event":"DELIVERY_COMPLETED","label":"Delivery Completed","subject":"Package {{trackingNumber}} delivered successfully","body":"Hi {{customerName}},\n\nGreat news! Your package ({{trackingNumber}}) was successfully delivered to {{recipientName}} on {{deliveryDate}}.\n\nThank you for choosing CityRider."},
  {"id":"UNSUCCESSFUL_ATTEMPT","event":"UNSUCCESSFUL_ATTEMPT","label":"Unsuccessful Delivery Attempt","subject":"Delivery attempt for {{trackingNumber}} was unsuccessful","body":"Hi {{customerName}},\n\nWe attempted to deliver your package ({{trackingNumber}}) to {{recipientName}} on {{attemptDate}} but were unable to complete the delivery.\n\nReason: {{reason}}\n\nWe will reattempt delivery shortly. Please ensure someone is available to receive the package."},
  {"id":"REATTEMPT_PLANNED","event":"REATTEMPT_PLANNED","label":"Reattempt Planned","subject":"Redelivery scheduled for {{trackingNumber}}","body":"Hi {{customerName}},\n\nWe have scheduled a redelivery for your package ({{trackingNumber}}) on {{reattemptDate}}.\n\nPlease ensure someone is available to receive the package at that time."}
]'::jsonb
WHERE "id" = 'default' AND "communicationTemplates" IS NULL;
