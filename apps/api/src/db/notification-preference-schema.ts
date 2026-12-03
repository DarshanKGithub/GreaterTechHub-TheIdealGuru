export const notificationPreferenceSchema = `
CREATE TABLE notification_preferences (
  user_id text PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  support boolean NOT NULL DEFAULT TRUE,
  membership boolean NOT NULL DEFAULT TRUE
);
`;
