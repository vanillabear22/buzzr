import os from 'node:os';
import type { Address } from '../../shared/protocol/index.ts';

type Interfaces = ReturnType<typeof os.networkInterfaces>;

/** Виртуальные адаптеры: Hyper-V, VirtualBox, VMware, WSL, Docker и т. п. */
const VIRTUAL_NAME = /vethernet|virtualbox|vbox|vmware|vmnet|wsl|docker|hyper-v|veth|virbr|br-[0-9a-f]/i;

function subnetRank(address: string): number {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  const second = Number(address.split('.')[1]);
  if (address.startsWith('172.') && second >= 16 && second <= 31) return 2;
  return 3;
}

/** IPv4 не-loopback адреса: сначала 192.168.*, 10.*, 172.16–31.*, прочие; виртуальные адаптеры в конце. */
export function rankAddresses(interfaces: Interfaces): Address[] {
  const items: { address: Address; rank: number }[] = [];
  const seen = new Set<string>();
  for (const [interfaceName, infos] of Object.entries(interfaces)) {
    for (const info of infos ?? []) {
      if (info.family !== 'IPv4' || info.internal || seen.has(info.address)) continue;
      seen.add(info.address);
      const rank = subnetRank(info.address) + (VIRTUAL_NAME.test(interfaceName) ? 4 : 0);
      items.push({ address: { address: info.address, interfaceName }, rank });
    }
  }
  // Array.prototype.sort стабилен: внутри ранга сохраняется порядок интерфейсов ОС.
  return items.sort((a, b) => a.rank - b.rank).map((item) => item.address);
}

export const FALLBACK_ADDRESS: Address = { address: 'localhost', interfaceName: 'loopback' };

/** Адреса этой машины для QR; если сети нет — `localhost`. */
export function listAddresses(): Address[] {
  const ranked = rankAddresses(os.networkInterfaces());
  return ranked.length > 0 ? ranked : [FALLBACK_ADDRESS];
}
