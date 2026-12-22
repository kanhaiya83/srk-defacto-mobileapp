import { describe, expect, it } from 'vitest';

import {
  dedupeByVehicle,
  formatVehicleNumber,
  isValidVehicleNumber,
  toVehicleRecord,
  vehicleSuggestions,
} from './vehicle';

const ram = toVehicleRecord({ vehicle_no: 'RJ-14-CA-1234', driver_name: 'Ram', mobile_no: '9876500001' });
const shyam = toVehicleRecord({ vehicle_no: 'RJ-19-GK-7259', driver_name: 'Shyam' });

it('puts the dashes into the plates it knows', () => {
  expect(formatVehicleNumber('rj14ca1234')).toBe('RJ-14-CA-1234');
  expect(formatVehicleNumber('22bh1234aa')).toBe('22-BH-1234-AA');
  expect(formatVehicleNumber('temp 55')).toBe('TEMP 55');
});

it('accepts standard, BH, temporary and no number at all', () => {
  for (const plate of ['RJ-14-CA-1234', '22 BH 1234 AA', 'TEMP55', '']) expect(isValidVehicleNumber(plate)).toBe(true);
  for (const plate of ['1234', 'RJ14']) expect(isValidVehicleNumber(plate)).toBe(false);
});

it('keeps the first record of each vehicle, however the number was typed', () => {
  const later = { ...ram, vehicle_no: 'RJ14CA1234', driver_name: 'Old driver' };
  expect(dedupeByVehicle([ram, later, shyam])).toEqual([ram, shyam]);
});

describe('vehicleSuggestions', () => {
  it('matches only the field being typed in, from two letters on', () => {
    expect(vehicleSuggestions([ram, shyam], 'driver_name', 'ya')).toEqual([shyam]);
    expect(vehicleSuggestions([ram, shyam], 'vehicle_no', 'rj-1')).toEqual([ram, shyam]);
    expect(vehicleSuggestions([ram, shyam], 'mobile_no', 'ram')).toEqual([]);
    expect(vehicleSuggestions([ram, shyam], 'driver_name', 'r')).toEqual([]);
  });
});
