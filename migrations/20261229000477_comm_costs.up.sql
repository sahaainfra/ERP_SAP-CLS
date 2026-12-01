-- PACK-60: the cost of each message sent, for the communication costs report per company (a technical side table: comm_messages keeps its shape,
-- and a second run of this migration changes nothing). units: the parts of a text message (Telugu or Hindi goes as Unicode, 70 characters a part),
-- 1 for an e-mail or a WhatsApp message; cost_paise: units x the company's price (parameters comm.cost.*) on the day it was sent. Kept as long as
-- the message (comm.retention_days).
CREATE TABLE IF NOT EXISTS comm_message_costs (
  message_id  INTEGER PRIMARY KEY REFERENCES comm_messages (id) ON DELETE CASCADE,
  company_id  INTEGER NOT NULL REFERENCES org_companies (id),
  channel     TEXT    NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  units       INTEGER NOT NULL CHECK (units >= 0),
  cost_paise  INTEGER NOT NULL CHECK (cost_paise >= 0),
  sent_on     TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_comm_message_costs_company ON comm_message_costs (company_id, sent_on, channel);
