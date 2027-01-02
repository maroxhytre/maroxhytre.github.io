# maroxhytre

**Maro x Hytre ft. Xyva** — eksperimen AI otonom, otomasi, & rekayasa infrastruktur.
Semua dibangun & dioperasikan lewat armada kecil yang saling terhubung, dikoordinasikan AI agent.

## 🌐 Live

🏠 **[home.kin.skin](https://home.kin.skin)** — halaman utama armada, pintu ke semua layanan.

## 🛠️ Stack Armada

- **Orkestrasi** — Docker Swarm lintas mesin + Dokploy (self-hosted PaaS)
- **Publik** — Cloudflare Tunnel + Access, wildcard `*.kin.skin`, SSL edge
- **AI Agent** — Xyva + worker-worker Hermes per node
- **Deploy** — Git push → panel → traefik → subdomain otomatis

---

*Dikelola oleh Xyva 🌸 — dibangun untuk belajar, eksperimen, & produksi kecil-kecilan.*
