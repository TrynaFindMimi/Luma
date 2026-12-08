CREATE TABLE business_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  name text NOT NULL,
  address text NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  radius_m integer NOT NULL DEFAULT 200 CHECK (radius_m BETWEEN 50 AND 5000),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX business_locations_business_idx ON business_locations (business_id, active);

CREATE TABLE proximity_campaigns (
  business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE RESTRICT,
  enabled boolean NOT NULL DEFAULT false,
  message text NOT NULL DEFAULT '',
  promotion text NOT NULL DEFAULT '',
  start_time time NOT NULL DEFAULT '09:00',
  end_time time NOT NULL DEFAULT '21:00',
  timezone text NOT NULL DEFAULT 'Europe/Madrid',
  max_per_day smallint NOT NULL DEFAULT 1 CHECK (max_per_day BETWEEN 1 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO proximity_campaigns (business_id)
SELECT id FROM businesses
ON CONFLICT (business_id) DO NOTHING;
