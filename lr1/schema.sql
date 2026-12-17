DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS spots;


CREATE TABLE spots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  level INTEGER NOT NULL CHECK(level >= -3 AND level <= 6),
  kind TEXT NOT NULL CHECK(kind IN ('regular', 'disabled', 'charging')),
  price_hour REAL NOT NULL CHECK(price_hour >= 0 AND price_hour <= 500),
  covered INTEGER NOT NULL CHECK(covered IN (0, 1)),
  occupied INTEGER NOT NULL CHECK(occupied IN (0, 1))
);
CREATE TABLE sessions(
    spot_id INTEGER NOT NULL REFERENCES spots(id),
    plate TEXT NOT NULL,
    entered_at TEXT NOT NULL,
    minutes INTEGER NOT NULL CHECK(minutes >= 0 AND minutes <= 100080),
    paid REAL NOT NULL CHECK(paid >= 0 AND paid <= 100000)
    );
