import { describe, expect, it } from 'vitest';
import { isLocalMachine, isLoopback } from './loopback.ts';

describe('isLoopback', () => {
  it.each(['127.0.0.1', '127.1.2.3', '::1', '::ffff:127.0.0.1', '::FFFF:127.0.0.1'])('%s — loopback', (address) => {
    expect(isLoopback(address)).toBe(true);
  });

  it.each(['192.168.1.5', '10.0.0.2', '::ffff:192.168.1.5', 'fe80::1', '', '127.0.0.1.evil.com', '1127.0.0.1'])(
    '%s — не loopback',
    (address) => {
      expect(isLoopback(address)).toBe(false);
    },
  );
});

describe('isLocalMachine', () => {
  const iface = (address: string, family: 'IPv4' | 'IPv6' = 'IPv4') => ({
    address,
    family,
    netmask: '255.255.255.0',
    mac: '00:00:00:00:00:00',
    internal: false,
    cidr: null,
    ...(family === 'IPv6' ? { scopeid: 0 } : {}),
  });
  const interfaces = { 'Wi-Fi': [iface('192.168.1.5'), iface('fe80::1', 'IPv6')] } as unknown as Parameters<
    typeof isLocalMachine
  >[1];

  it('loopback и адреса своих интерфейсов — локальные', () => {
    expect(isLocalMachine('127.0.0.1', interfaces)).toBe(true);
    expect(isLocalMachine('192.168.1.5', interfaces)).toBe(true);
    expect(isLocalMachine('::ffff:192.168.1.5', interfaces)).toBe(true);
    expect(isLocalMachine('FE80::1', interfaces)).toBe(true);
  });

  it('чужие адреса — не локальные', () => {
    expect(isLocalMachine('192.168.1.6', interfaces)).toBe(false);
    expect(isLocalMachine('', interfaces)).toBe(false);
  });
});
