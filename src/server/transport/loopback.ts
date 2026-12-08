import { networkInterfaces } from 'node:os';

type Interfaces = ReturnType<typeof networkInterfaces>;

/** `true`, если адрес сокета — loopback: `127.0.0.0/8`, `::1` или IPv4-mapped `::ffff:127.*`. */
export function isLoopback(address: string): boolean {
  const value = normalize(address);
  return value === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value);
}

/**
 * `true`, если соединение пришло с этой же машины: loopback или адрес одного из её интерфейсов
 * (ведущий открыл пульт по собственному LAN-IP, например `http://192.168.1.5:3000/host`).
 */
export function isLocalMachine(address: string, interfaces: Interfaces = networkInterfaces()): boolean {
  if (isLoopback(address)) return true;
  const value = normalize(address);
  return Object.values(interfaces).some((list) => list?.some((item) => normalize(item.address) === value) ?? false);
}

function normalize(address: string): string {
  return address.toLowerCase().replace(/^::ffff:/, '');
}
