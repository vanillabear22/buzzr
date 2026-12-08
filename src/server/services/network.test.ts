import type os from 'node:os';
import { describe, expect, it } from 'vitest';
import { rankAddresses } from './network.ts';

type Interfaces = ReturnType<typeof os.networkInterfaces>;

function iface(address: string, internal = false, family: 'IPv4' | 'IPv6' = 'IPv4') {
  return { address, netmask: '255.255.255.0', family, mac: '00:00:00:00:00:00', internal, cidr: null } as const;
}

describe('rankAddresses', () => {
  it('отбрасывает loopback и IPv6', () => {
    const result = rankAddresses({
      lo: [iface('127.0.0.1', true)],
      Ethernet: [iface('fe80::1', false, 'IPv6'), iface('192.168.1.5')],
    } as Interfaces);
    expect(result).toEqual([{ address: '192.168.1.5', interfaceName: 'Ethernet' }]);
  });

  it('порядок подсетей: 192.168, 10, 172.16-31, прочие', () => {
    const result = rankAddresses({
      a: [iface('8.8.8.8')],
      b: [iface('172.20.0.1')],
      c: [iface('10.0.0.2')],
      d: [iface('192.168.0.9')],
      e: [iface('172.40.0.1')],
    } as Interfaces);
    expect(result.map((item) => item.address)).toEqual(['192.168.0.9', '10.0.0.2', '172.20.0.1', '8.8.8.8', '172.40.0.1']);
  });

  it('виртуальные адаптеры в конце, даже с 192.168', () => {
    const result = rankAddresses({
      'vEthernet (WSL)': [iface('192.168.50.1')],
      'VirtualBox Host-Only Network': [iface('192.168.56.1')],
      'Wi-Fi': [iface('8.8.4.4')],
    } as Interfaces);
    expect(result.map((item) => item.interfaceName)).toEqual([
      'Wi-Fi',
      'vEthernet (WSL)',
      'VirtualBox Host-Only Network',
    ]);
  });

  it('пустой результат без сетей', () => {
    expect(rankAddresses({ lo: [iface('127.0.0.1', true)] } as Interfaces)).toEqual([]);
  });
});
