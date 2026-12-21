CREATE EXTENSION IF NOT EXISTS postgis;
CREATE SCHEMA demo;

CREATE TABLE demo.locations (
  location_id integer PRIMARY KEY,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL
);

CREATE VIEW public.trusted_breeze_locations AS
SELECT location_id, 'demo'::text AS comparison_group, latitude, longitude
FROM demo.locations;

-- Only the Data Source App sees which anomalies were injected.
CREATE TABLE demo.readings (
  location_id integer NOT NULL REFERENCES demo.locations,
  measured_at timestamp NOT NULL,
  pm25 double precision,
  scenario text NOT NULL,
  batch integer NOT NULL,
  is_pm25_outlier boolean,
  PRIMARY KEY (location_id, measured_at)
);
