// Hosting / cloud / scanner networks. A request coming from one of these is machine traffic far more often than a person.
//
// Sources (the public lists this is a short, hand-picked subset of; every ASN's holder name was checked against RIPEstat, December 2026):
//   https://github.com/brianhama/bad-asn-list          (cloud / hosting / colocation ASNs)
//   https://github.com/X4BNet/lists_vpn                (datacenter and VPN ASNs)
//   https://stat.ripe.net/data/as-overview/data.json?resource=AS<number>   (who holds an ASN)
//
// TO ADD ONE: add its number under the right name (check the holder with the RIPEstat address above), or extend ORG_PATTERN.
//
// LEFT OUT ON PURPOSE, because real people browse through them:
//   15169 Google (consumer services and VPN egress; Google Cloud customers use 396982), 16591 Google Fiber,
//   13335 Cloudflare (WARP, iCloud Private Relay), 54113 Fastly and 20940 / 36183 Akamai CDN (Private Relay),
//   and every access ISP, mobile carrier and transit network.
// KNOWN LIMIT: a person using a commercial VPN that exits in a datacenter (M247, Datacamp, ...) is counted as a bot.

const BY_PROVIDER = {
  "Amazon / AWS": [16509, 14618, 8987],
  "Google Cloud": [396982, 19527],
  "Microsoft / Azure": [8075, 8068, 8069],
  "DigitalOcean": [14061, 62567, 393406],
  "Hetzner": [24940, 213230, 212317],
  "OVH": [16276, 35540],
  "Linode (Akamai Connected Cloud)": [63949],
  "Vultr / Choopa": [20473],
  "Contabo": [51167, 40021, 141995],
  "Oracle Cloud": [31898],
  "Alibaba Cloud": [45102, 37963, 134963],
  "Tencent Cloud": [132203, 45090],
  "Huawei Cloud": [136907, 55990],
  "Scaleway": [12876],
  "Leaseweb": [60781, 16265, 28753, 30633, 395954],
  "M247 / Datacamp": [9009, 60068, 212238],
  "Other hosting": [36352, 47583, 26496, 22612, 46606, 53667, 40676, 21859, 55286, 32097, 49981, 43350, 135377, 38365, 55967, 14956, 396356, 262287, 10439],
  "Internet scanners": [398324, 398705, 398722, 211298],
};

export const HOSTING_ASNS = new Set(Object.values(BY_PROVIDER).flat());

/** Fallback for networks not in the list: matched against request.cf.asOrganization. Deliberately specific ("Google Cloud", not "Google"). */
export const ORG_PATTERN = /\b(amazon\.com|amazon technologies|amazon data services|aws|microsoft azure|google cloud|digital ?ocean|hetzner|ovh(cloud)?|linode|akamai connected cloud|vultr|choopa|constant company|contabo|oracle cloud|oracle corporation|alibaba|aliyun|tencent|huawei cloud|huawei clouds|scaleway|leaseweb|m247|colocrossing|hostinger|censys|hosting|data ?cent(er|re)s?|colocation|vps|dedicated servers?)\b/i;

/** True when the network is a hosting / cloud network. Unknown or missing values are false (a person). */
export function isHostingNetwork(asn, asOrganization) {
  if (HOSTING_ASNS.has(Number(asn))) return true;
  return typeof asOrganization === "string" && ORG_PATTERN.test(asOrganization);
}
