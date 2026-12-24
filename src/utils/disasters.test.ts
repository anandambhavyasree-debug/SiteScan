import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGibsTileUrl,
  buildUnifiedAlerts,
  earthquakeSeverityColor,
  filterEarthquakes,
  GIBS_LAYERS,
  wmoCodeToLabel,
} from './disasters';
import type { EarthquakeEvent, EonetEvent, GdacsEvent } from '../types';

test('buildGibsTileUrl produces valid NASA GIBS WMTS tile template', () => {
  const layer = GIBS_LAYERS[0];
  const url = buildGibsTileUrl(layer, '2026-12-20');
  assert.ok(url.includes('gibs.earthdata.nasa.gov/wmts/epsg3857/best/'));
  assert.ok(url.includes(layer.id));
  assert.ok(url.includes('2026-12-20'));
  assert.ok(url.endsWith('.jpg'));
});

test('filterEarthquakes filters by magnitude and search text sorted newest first', () => {
  const events: EarthquakeEvent[] = [
    {
      id: '1',
      title: 'M 3.2 - California',
      mag: 3.2,
      place: 'California',
      time: 1000,
      updated: null,
      depthKm: 8,
      lat: 35,
      lng: -119,
      tsunami: false,
      alert: null,
      felt: null,
      url: null,
      status: 'reviewed',
      source: 'USGS',
    },
    {
      id: '2',
      title: 'M 5.8 - Japan',
      mag: 5.8,
      place: 'Honshu, Japan',
      time: 2000,
      updated: null,
      depthKm: 25,
      lat: 36,
      lng: 140,
      tsunami: true,
      alert: 'orange',
      felt: 50,
      url: null,
      status: 'reviewed',
      source: 'USGS',
    },
  ];
  assert.equal(filterEarthquakes(events, 4.5, '').length, 1);
  assert.equal(filterEarthquakes(events, 2, 'japan')[0].id, '2');
  assert.equal(earthquakeSeverityColor(5.8), '#D64545');
  assert.equal(wmoCodeToLabel(95), 'Thunderstorm');
});

test('buildUnifiedAlerts merges official alerts and satellite observations honestly', () => {
  const quakes: EarthquakeEvent[] = [
    {
      id: 'eq1',
      title: 'M 6.1 - Pacific',
      mag: 6.1,
      place: 'Pacific',
      time: Date.parse('2026-12-22T00:00:00Z'),
      updated: null,
      depthKm: 12,
      lat: 0,
      lng: 140,
      tsunami: true,
      alert: 'red',
      felt: null,
      url: 'https://earthquake.usgs.gov/',
      status: 'reviewed',
      source: 'USGS Earthquake API',
    },
  ];
  const eonet: EonetEvent[] = [
    {
      id: 'wf1',
      title: 'Wildfire A',
      description: '',
      categoryId: 'wildfires',
      categoryTitle: 'Wildfires',
      date: '2026-12-21T00:00:00Z',
      closed: null,
      status: 'Active Observation',
      lat: 34,
      lng: -118,
      magnitudeValue: null,
      magnitudeUnit: null,
      sourceUrl: null,
      sourceId: 'InciWeb',
      source: 'NASA EONET v3',
    },
  ];
  const gdacs: GdacsEvent[] = [
    {
      id: 'g1',
      eventType: 'FL',
      name: 'Flood Alert',
      description: '',
      country: 'India',
      alertLevel: 'Orange',
      severityText: 'Moderate',
      fromDate: '2026-12-23T00:00:00Z',
      toDate: '',
      lat: 17,
      lng: 78,
      sourceUrl: 'https://www.gdacs.org/',
      source: 'GDACS (UN/EC)',
      official: true,
    },
  ];
  const alerts = buildUnifiedAlerts(quakes, eonet, gdacs);
  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].id, 'g1');
  assert.equal(alerts[0].kind, 'Official Alert');
  assert.equal(alerts[2].kind, 'Satellite Observation');
});
