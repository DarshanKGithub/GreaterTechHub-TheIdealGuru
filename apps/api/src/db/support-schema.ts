export const supportSchema = `
CREATE TABLE support_tickets (
  _id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users,
  request_key uuid NOT NULL,
  assignee_id text REFERENCES users,
  subject text NOT NULL CHECK (length(subject) BETWEEN 4 AND 120),
  category text NOT NULL CHECK (category IN ('account', 'learning', 'payment', 'service', 'other')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, request_key)
);
CREATE INDEX support_tickets_owner_idx ON support_tickets (owner_id, _id DESC);
CREATE INDEX support_tickets_queue_idx ON support_tickets (status, _id DESC);

CREATE TABLE support_messages (
  number bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id text NOT NULL REFERENCES support_tickets ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES users,
  author_kind text NOT NULL CHECK (author_kind IN ('customer', 'staff')),
  kind text NOT NULL CHECK (kind IN ('message', 'note', 'resolved', 'reopened')),
  body text NOT NULL CHECK (length(body) <= 3000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'note' OR author_kind = 'staff')
);
CREATE INDEX support_messages_ticket_idx ON support_messages (ticket_id, number DESC);
CREATE INDEX support_messages_customer_idx ON support_messages (ticket_id, number DESC) WHERE kind <> 'note';

CREATE TABLE notifications (
  _id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('support', 'membership', 'learning', 'booking', 'payment', 'security', 'announcement', 'career')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  support_ticket_id text REFERENCES support_tickets ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX notifications_user_idx ON notifications (user_id, _id DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id, created_at) WHERE read_at IS NULL;
`;
