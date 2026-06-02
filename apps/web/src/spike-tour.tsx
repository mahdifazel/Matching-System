// SPIKE: 4-screen LedgerArc preview tour. Replaced by the real
// design system + portal screens in EPIC-04 / EPIC-16+.
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileText,
  Filter,
  GitBranch,
  Inbox,
  Lock,
  Plus,
  Receipt,
  Search,
  Shield,
  Sparkles,
  TrendingUp,
  Unlock,
  Users,
  Zap,
} from "lucide-react";
import { useState, type ReactElement, type ReactNode } from "react";

// ───────────────────────────────────────────────────────────────────────────
// Primitives
// ───────────────────────────────────────────────────────────────────────────

function gbp(amount: number): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(amount);
}

type ScoreVariant = "high" | "mid" | "low";
function scoreVariant(score: number): ScoreVariant {
  if (score >= 75) return "high";
  if (score >= 50) return "mid";
  return "low";
}

interface ScoreBarProps {
  value: number;
  label?: string;
  explanation?: string;
}

function ScoreBar({ value, label, explanation }: ScoreBarProps): ReactElement {
  const variant = scoreVariant(value);
  return (
    <div className="score-cell">
      <div className="score-cell__header">
        <span style={{ fontSize: "var(--text-body-sm)", color: "var(--color-text-secondary)" }}>
          {label ?? "Suitability"}
        </span>
        <span className="score-cell__value tabular">{value}</span>
      </div>
      <div
        className="score-bar"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`score-bar__fill score-bar__fill--${variant}`}
          style={{ width: `${value}%` }}
        />
      </div>
      {explanation && <div className="score-cell__explanation">{explanation}</div>}
    </div>
  );
}

type LoanStatus = "draft" | "matching" | "shared" | "terms_received" | "completed" | "withdrawn";
const STATUS_META: Record<
  LoanStatus,
  { label: string; variant: "neutral" | "info" | "warning" | "success" }
> = {
  draft: { label: "Draft", variant: "neutral" },
  matching: { label: "Matching", variant: "info" },
  shared: { label: "Shared", variant: "info" },
  terms_received: { label: "Terms received", variant: "warning" },
  completed: { label: "Completed", variant: "success" },
  withdrawn: { label: "Withdrawn", variant: "neutral" },
};

function LoanStatusBadge({ status }: { status: LoanStatus }): ReactElement {
  const meta = STATUS_META[status];
  const icon = meta.variant === "success" ? <CheckCircle2 size={12} /> : <span aria-hidden>●</span>;
  return (
    <span className={`badge badge--${meta.variant}`}>
      {icon} {meta.label}
    </span>
  );
}

type Tier = "free" | "t1" | "t2" | "t3" | "external";
const TIER_LABEL: Record<Tier, string> = {
  free: "Free Tier",
  t1: "Tier 1",
  t2: "Tier 2",
  t3: "Tier 3",
  external: "External",
};
function TierBadge({ tier }: { tier: Tier }): ReactElement {
  return <span className={`tier-badge tier-badge--${tier}`}>{TIER_LABEL[tier]}</span>;
}

interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
}

interface SidebarProps {
  variant: "broker" | "lender" | "admin";
  items: NavItem[];
  activeId: string;
  onPick: (id: string) => void;
  groupTitle?: string;
}

function Sidebar({ variant, items, activeId, onPick, groupTitle }: SidebarProps): ReactElement {
  return (
    <aside className="sidebar" aria-label={`${variant} navigation`}>
      {groupTitle && <div className="sidebar__group">{groupTitle}</div>}
      {items.map((item) => (
        <button
          key={item.id}
          className={`sidebar__item ${item.id === activeId ? "is-active" : ""}`}
          onClick={() => onPick(item.id)}
        >
          {item.icon}
          {item.label}
        </button>
      ))}
      <div className="sidebar__separator" />
      <button className="sidebar__item">
        <Compass size={20} strokeWidth={1.5} />
        Help
      </button>
    </aside>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Screen 1 · Broker Dashboard
// ───────────────────────────────────────────────────────────────────────────

interface PipelineCase {
  ref: string;
  amount: number;
  borrower: string;
  days: number;
  status: LoanStatus;
}

const BROKER_PIPELINE: Record<LoanStatus, PipelineCase[]> = {
  draft: [
    { ref: "LN-1018", amount: 420000, borrower: "Pendragon Ltd", days: 1, status: "draft" },
    { ref: "LN-1019", amount: 1_200_000, borrower: "Marlow Holdings", days: 2, status: "draft" },
  ],
  matching: [
    { ref: "LN-1014", amount: 750_000, borrower: "Severn Bridge LLP", days: 3, status: "matching" },
    {
      ref: "LN-1015",
      amount: 2_400_000,
      borrower: "Ravenscourt Investments",
      days: 1,
      status: "matching",
    },
    { ref: "LN-1016", amount: 880_000, borrower: "Eastdean Group", days: 4, status: "matching" },
  ],
  shared: [
    { ref: "LN-1011", amount: 1_500_000, borrower: "Harbinger Capital", days: 5, status: "shared" },
    { ref: "LN-1012", amount: 650_000, borrower: "Mayfield Devs", days: 6, status: "shared" },
  ],
  terms_received: [
    {
      ref: "LN-1009",
      amount: 925_000,
      borrower: "Aldwych Studios",
      days: 2,
      status: "terms_received",
    },
    {
      ref: "LN-1010",
      amount: 3_100_000,
      borrower: "Northwood Estates",
      days: 1,
      status: "terms_received",
    },
  ],
  completed: [],
  withdrawn: [],
};

function BrokerDashboard(): ReactElement {
  const columns: { status: LoanStatus; cases: PipelineCase[] }[] = [
    { status: "draft", cases: BROKER_PIPELINE.draft },
    { status: "matching", cases: BROKER_PIPELINE.matching },
    { status: "shared", cases: BROKER_PIPELINE.shared },
    { status: "terms_received", cases: BROKER_PIPELINE.terms_received },
  ];
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-header__title">My loan cases</h1>
          <div className="page-header__subtitle">
            12 active across 4 stages · 2 awaiting acceptance
          </div>
        </div>
        <button className="btn btn--primary">
          <Plus size={16} strokeWidth={1.8} /> New loan case
        </button>
      </div>

      <div className="kpi-row">
        <div className="kpi-card">
          <div className="kpi-card__label">Active</div>
          <div className="kpi-card__value tabular">12</div>
          <div className="kpi-card__sub">+3 this week</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Matching now</div>
          <div className="kpi-card__value tabular">4</div>
          <div className="kpi-card__sub">Avg time to first match: 18 min</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Terms received</div>
          <div className="kpi-card__value tabular is-accent">2</div>
          <div className="kpi-card__sub">£4.0m total exposure</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Completion rate (90d)</div>
          <div className="kpi-card__value tabular">68%</div>
          <div className="kpi-card__sub">+4pp vs prior period</div>
        </div>
      </div>

      <div className="pipeline">
        {columns.map(({ status, cases }) => (
          <section className="pipeline__col" key={status} aria-label={STATUS_META[status].label}>
            <div className="pipeline__col-head">
              <span className="pipeline__col-title">{STATUS_META[status].label}</span>
              <span className="pipeline__col-count tabular">{cases.length}</span>
            </div>
            {cases.map((c) => (
              <article className="pipeline__card" key={c.ref}>
                <div className="pipeline__card-ref">{c.ref}</div>
                <div className="pipeline__card-amount">{gbp(c.amount)}</div>
                <div className="pipeline__card-meta">{c.borrower}</div>
                <div className="pipeline__card-footer">
                  <LoanStatusBadge status={c.status} />
                  <span
                    style={{ fontSize: "var(--text-body-sm)", color: "var(--color-text-tertiary)" }}
                  >
                    {c.days}d
                  </span>
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Screen 2 · Match Results
// ───────────────────────────────────────────────────────────────────────────

interface MatchRow {
  rank: number;
  lender: string;
  tier: Tier;
  product: string;
  productCode: string;
  score: number;
  rate: string;
  speedDays: number;
  explanation: string;
  rejections?: string[];
}

const MATCHES: MatchRow[] = [
  {
    rank: 1,
    lender: "LenderCo",
    tier: "t2",
    product: "Residential bridging 70% LTV",
    productCode: "LCO-RB-70",
    score: 87,
    rate: "0.85%",
    speedDays: 14,
    explanation: "Core criteria fit · Strong LTV buffer · Tier 2 commercial",
  },
  {
    rank: 2,
    lender: "AltBridge",
    tier: "t1",
    product: "Resi Bridge 75% LTV",
    productCode: "ALT-RB-75",
    score: 74,
    rate: "0.90%",
    speedDays: 18,
    explanation: "Good LTV headroom · Medium response rate",
  },
  {
    rank: 3,
    lender: "Capital Wharf",
    tier: "t3",
    product: "Heavy refurb bridging",
    productCode: "CW-HRB-65",
    score: 71,
    rate: "0.95%",
    speedDays: 12,
    explanation: "Borrower profile match · Slightly low rate competitiveness",
  },
  {
    rank: 4,
    lender: "Northwood Finance",
    tier: "external",
    product: "Bridging — open market",
    productCode: "NF-BRG-OPEN",
    score: 58,
    rate: "1.05%",
    speedDays: 25,
    explanation: "Outside subscription · Higher rate · Slower completion",
  },
  {
    rank: 5,
    lender: "Coastline Capital",
    tier: "t1",
    product: "Resi Bridge — investor",
    productCode: "CC-RBI-65",
    score: 41,
    rate: "1.20%",
    speedDays: 21,
    explanation: "Marginal LTV fit · Sector mismatch",
  },
];

const REJECTED_PRODUCTS = [
  {
    lender: "Sterling Bridging",
    reasons: ["LTV exceeds product maximum", "Loan term outside 6–18m band"],
  },
  {
    lender: "Mercian Finance",
    reasons: ["Borrower entity not accepted (LLP)", "Region not in coverage list"],
  },
];

function MatchResults(): ReactElement {
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-header__title">Match results</h1>
          <div className="page-header__subtitle">
            5 products ranked · 2 ineligible · Algorithm v3.2 · 12 sec ago
          </div>
        </div>
        <button className="btn btn--secondary">
          <Sparkles size={16} strokeWidth={1.8} /> Compare selected
        </button>
      </div>

      <section className="loan-summary" aria-label="Loan summary">
        <div>
          <div className="loan-summary__cell-label">Case ref</div>
          <div className="loan-summary__cell-value mono">LN-1014</div>
        </div>
        <div>
          <div className="loan-summary__cell-label">Loan amount</div>
          <div className="loan-summary__cell-value tabular">{gbp(750_000)}</div>
        </div>
        <div>
          <div className="loan-summary__cell-label">LTV</div>
          <div className="loan-summary__cell-value tabular">62.5%</div>
        </div>
        <div>
          <div className="loan-summary__cell-label">Term</div>
          <div className="loan-summary__cell-value tabular">12 months</div>
        </div>
        <div>
          <div className="loan-summary__cell-label">Type</div>
          <div className="loan-summary__cell-value">Resi bridging</div>
        </div>
      </section>

      <div className="toolbar">
        <button className="btn btn--secondary">
          <Filter size={16} /> Sort: Best match
        </button>
        <button className="btn btn--ghost">
          <Search size={16} /> Filter
        </button>
        <div className="toolbar__spacer" />
        <button className="btn btn--ghost">Show 2 ineligible products</button>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Lender</th>
              <th>Product</th>
              <th>Suitability</th>
              <th className="is-numeric">Rate</th>
              <th className="is-numeric">Speed</th>
              <th aria-label="actions" />
            </tr>
          </thead>
          <tbody>
            {MATCHES.map((m) => (
              <tr key={m.rank}>
                <td className="rank">#{m.rank}</td>
                <td>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontWeight: 600 }}>{m.lender}</span>
                    <TierBadge tier={m.tier} />
                  </div>
                </td>
                <td>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span>{m.product}</span>
                    <span className="mono" style={{ color: "var(--color-text-tertiary)" }}>
                      {m.productCode}
                    </span>
                  </div>
                </td>
                <td style={{ minWidth: 260 }}>
                  <ScoreBar value={m.score} explanation={m.explanation} />
                </td>
                <td className="is-numeric mono">{m.rate}</td>
                <td className="is-numeric tabular">{m.speedDays}d</td>
                <td className="is-numeric">
                  <button className="btn btn--secondary">
                    Request terms <ChevronRight size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="section-title">
        Ineligible products{" "}
        <span className="section-title__sub">2 hidden · click a chip to learn more</span>
      </h2>
      <div className="data-table-wrap" style={{ padding: "var(--space-4)" }}>
        {REJECTED_PRODUCTS.map((r) => (
          <div key={r.lender} style={{ marginBottom: "var(--space-3)" }}>
            <div style={{ fontWeight: 600, marginBottom: "var(--space-2)" }}>{r.lender}</div>
            {r.reasons.map((reason) => (
              <span key={reason} className="eligibility-chip">
                <span aria-hidden>✕</span> {reason}
              </span>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Screen 3 · Lender Dashboard (mixed full + freemium teaser)
// ───────────────────────────────────────────────────────────────────────────

interface MatchedCase {
  ref: string;
  amount: number;
  ltv: number;
  region: string;
  sector: string;
  score: number;
  scoreLabel: string;
}

const LENDER_FULL_CASES: MatchedCase[] = [
  {
    ref: "LN-1014",
    amount: 750_000,
    ltv: 62.5,
    region: "NW London",
    sector: "Residential bridging",
    score: 87,
    scoreLabel: "Strong fit — within all 4 active criteria",
  },
  {
    ref: "LN-1009",
    amount: 925_000,
    ltv: 58.3,
    region: "M4 corridor",
    sector: "Heavy refurb",
    score: 79,
    scoreLabel: "Good fit — exit strategy slightly weak",
  },
  {
    ref: "LN-1011",
    amount: 1_500_000,
    ltv: 67.0,
    region: "Greater Manchester",
    sector: "Commercial",
    score: 73,
    scoreLabel: "Acceptable — LTV close to cap",
  },
];

interface FreemiumCase {
  sizeBand: string;
  region: string;
  ltvBand: string;
  rankBand: string;
}

const FREEMIUM_CASES: FreemiumCase[] = [
  { sizeBand: "£500k – £750k", region: "London", ltvBand: "60 – 65%", rankBand: "#2 of 8" },
  { sizeBand: "£1m – £2m", region: "South East", ltvBand: "55 – 60%", rankBand: "#3 of 6" },
];

function LenderDashboard(): ReactElement {
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-header__title">Matched opportunities</h1>
          <div className="page-header__subtitle">5 active matches · Updated 4 min ago</div>
        </div>
        <button className="btn btn--secondary">
          <TrendingUp size={16} /> Performance dashboard
        </button>
      </div>

      <div className="kpi-row">
        <div className="kpi-card">
          <div className="kpi-card__label">This week</div>
          <div className="kpi-card__value tabular">23</div>
          <div className="kpi-card__sub">Matched cases</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Terms issued</div>
          <div className="kpi-card__value tabular is-accent">7</div>
          <div className="kpi-card__sub">3 awaiting acceptance</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Median time to terms</div>
          <div className="kpi-card__value tabular">22h</div>
          <div className="kpi-card__sub">SLA: under 36h ✓</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Lender quality score</div>
          <div className="kpi-card__value tabular">81</div>
          <div className="kpi-card__sub">Top 12% across platform</div>
        </div>
      </div>

      <h2 className="section-title">
        <Unlock
          size={18}
          style={{ verticalAlign: "middle", marginRight: 8, color: "var(--green-600)" }}
        />
        Full-access opportunities
        <span className="section-title__sub">Tier 2 subscription — 3 of 3</span>
      </h2>
      <div className="case-cards">
        {LENDER_FULL_CASES.map((c) => (
          <article className="case-card" key={c.ref}>
            <div className="case-card__header">
              <div>
                <div className="case-card__ref">{c.ref}</div>
                <div className="case-card__title">{c.sector}</div>
              </div>
              <TierBadge tier="t2" />
            </div>
            <div className="case-card__grid">
              <div>
                <div className="case-card__cell-label">Loan size</div>
                <div className="case-card__cell-value tabular">{gbp(c.amount)}</div>
              </div>
              <div>
                <div className="case-card__cell-label">LTV</div>
                <div className="case-card__cell-value tabular">{c.ltv.toFixed(1)}%</div>
              </div>
              <div>
                <div className="case-card__cell-label">Region</div>
                <div className="case-card__cell-value">{c.region}</div>
              </div>
            </div>
            <ScoreBar
              value={c.score}
              label="Suitability vs your product"
              explanation={c.scoreLabel}
            />
            <div className="case-card__footer">
              <button className="btn btn--ghost">Decline</button>
              <button className="btn btn--primary">Issue terms</button>
            </div>
          </article>
        ))}
      </div>

      <h2 className="section-title">
        <Lock
          size={18}
          style={{ verticalAlign: "middle", marginRight: 8, color: "var(--slate-400)" }}
        />
        Matched demand preview
        <span className="section-title__sub">Free tier · upgrade to access full case data</span>
      </h2>
      <div className="case-cards">
        {FREEMIUM_CASES.map((c) => (
          <article className="freemium-card" key={`${c.sizeBand}-${c.region}`}>
            <div className="freemium-card__header">
              <Lock size={20} className="freemium-card__lock" strokeWidth={1.5} />
              This case matches your product criteria
            </div>
            <div className="freemium-card__grid">
              <div>
                <div className="freemium-card__cell-label">Loan size</div>
                <div className="freemium-card__cell-value tabular">{c.sizeBand}</div>
              </div>
              <div>
                <div className="freemium-card__cell-label">Region</div>
                <div className="freemium-card__cell-value">{c.region}</div>
              </div>
              <div>
                <div className="freemium-card__cell-label">LTV band</div>
                <div className="freemium-card__cell-value tabular">{c.ltvBand}</div>
              </div>
              <div>
                <div className="freemium-card__cell-label">Rank position</div>
                <div className="freemium-card__cell-value tabular">{c.rankBand}</div>
              </div>
            </div>
            <button className="btn btn--primary freemium-card__cta">
              Upgrade to view full case <ChevronRight size={14} />
            </button>
          </article>
        ))}
      </div>
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Screen 4 · Admin Commission Ledger
// ───────────────────────────────────────────────────────────────────────────

type CommissionStatus = "pending" | "invoiced" | "paid" | "disputed";
const COMMISSION_BADGE: Record<
  CommissionStatus,
  { label: string; variant: "neutral" | "info" | "warning" | "success" | "error" }
> = {
  pending: { label: "Pending", variant: "neutral" },
  invoiced: { label: "Invoiced", variant: "info" },
  paid: { label: "Paid", variant: "success" },
  disputed: { label: "Disputed", variant: "error" },
};

interface CommissionRow {
  loanRef: string;
  lender: string;
  tier: Tier;
  gross: number;
  rateBps: 15 | 25;
  commission: number;
  status: CommissionStatus;
  date: string;
}

const COMMISSION_ROWS: CommissionRow[] = [
  {
    loanRef: "LN-1001",
    lender: "LenderCo",
    tier: "t2",
    gross: 750_000,
    rateBps: 15,
    commission: 1125,
    status: "paid",
    date: "12 May 2026",
  },
  {
    loanRef: "LN-1003",
    lender: "AltBridge",
    tier: "t1",
    gross: 1_250_000,
    rateBps: 15,
    commission: 1875,
    status: "paid",
    date: "14 May 2026",
  },
  {
    loanRef: "LN-1004",
    lender: "Northwood Finance",
    tier: "external",
    gross: 900_000,
    rateBps: 25,
    commission: 2250,
    status: "paid",
    date: "16 May 2026",
  },
  {
    loanRef: "LN-1006",
    lender: "Capital Wharf",
    tier: "t3",
    gross: 2_400_000,
    rateBps: 15,
    commission: 3600,
    status: "invoiced",
    date: "22 May 2026",
  },
  {
    loanRef: "LN-1007",
    lender: "Coastline Capital",
    tier: "t1",
    gross: 480_000,
    rateBps: 15,
    commission: 720,
    status: "invoiced",
    date: "24 May 2026",
  },
  {
    loanRef: "LN-1010",
    lender: "Sterling Bridging",
    tier: "external",
    gross: 3_100_000,
    rateBps: 25,
    commission: 7750,
    status: "pending",
    date: "30 May 2026",
  },
  {
    loanRef: "LN-1011",
    lender: "LenderCo",
    tier: "t2",
    gross: 1_500_000,
    rateBps: 15,
    commission: 2250,
    status: "pending",
    date: "31 May 2026",
  },
  {
    loanRef: "LN-1012",
    lender: "Mercian Finance",
    tier: "external",
    gross: 650_000,
    rateBps: 25,
    commission: 1625,
    status: "disputed",
    date: "01 Jun 2026",
  },
];

const COMMISSION_TOTAL = COMMISSION_ROWS.reduce((sum, r) => sum + r.commission, 0);

function AdminCommissionLedger(): ReactElement {
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-header__title">Commission ledger</h1>
          <div className="page-header__subtitle">
            8 entries · Algorithm v3.2 · Money-critical · Append-only
          </div>
        </div>
        <button className="btn btn--secondary">
          <Receipt size={16} /> Export CSV
        </button>
      </div>

      <div className="commission-summary">
        <div className="commission-hero">
          <div className="commission-hero__label">This month, commission booked</div>
          <div className="commission-hero__value">{gbp(COMMISSION_TOTAL)}</div>
          <div className="commission-hero__sub">
            Paid ·{" "}
            {gbp(
              COMMISSION_ROWS.filter((r) => r.status === "paid").reduce(
                (s, r) => s + r.commission,
                0,
              ),
            )}{" "}
            · Invoiced ·{" "}
            {gbp(
              COMMISSION_ROWS.filter((r) => r.status === "invoiced").reduce(
                (s, r) => s + r.commission,
                0,
              ),
            )}{" "}
            · Pending ·{" "}
            {gbp(
              COMMISSION_ROWS.filter((r) => r.status === "pending").reduce(
                (s, r) => s + r.commission,
                0,
              ),
            )}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Paid</div>
          <div className="kpi-card__value tabular">3</div>
          <div className="kpi-card__sub">cases</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Invoiced</div>
          <div className="kpi-card__value tabular">2</div>
          <div className="kpi-card__sub">awaiting payment</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Disputed</div>
          <div className="kpi-card__value tabular" style={{ color: "var(--red-600)" }}>
            1
          </div>
          <div className="kpi-card__sub">needs review</div>
        </div>
      </div>

      <div className="toolbar">
        <button className="btn btn--secondary">
          <Filter size={16} /> Status: All
        </button>
        <button className="btn btn--ghost">
          <Search size={16} /> Filter lender
        </button>
        <div className="toolbar__spacer" />
        <span style={{ fontSize: "var(--text-body-sm)", color: "var(--color-text-tertiary)" }}>
          Showing 8 of 8 — May 2026
        </span>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Loan</th>
              <th>Lender</th>
              <th>Tier</th>
              <th className="is-numeric">Gross loan</th>
              <th className="is-numeric">Rate</th>
              <th className="is-numeric">Commission</th>
              <th>Status</th>
              <th className="is-numeric">Date</th>
            </tr>
          </thead>
          <tbody>
            {COMMISSION_ROWS.map((r) => {
              const badge = COMMISSION_BADGE[r.status];
              return (
                <tr key={r.loanRef}>
                  <td className="is-mono">{r.loanRef}</td>
                  <td>{r.lender}</td>
                  <td>
                    <TierBadge tier={r.tier} />
                  </td>
                  <td className="is-numeric tabular">{gbp(r.gross)}</td>
                  <td className="is-numeric mono">0.{r.rateBps}%</td>
                  <td className="is-numeric commission-row__amount">{gbp(r.commission)}</td>
                  <td>
                    <span className={`badge badge--${badge.variant}`}>● {badge.label}</span>
                  </td>
                  <td className="is-numeric">{r.date}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Shell
// ───────────────────────────────────────────────────────────────────────────

type Portal = "broker" | "lender" | "admin";

const BROKER_NAV: NavItem[] = [
  { id: "dashboard", label: "My cases", icon: <FileText size={20} strokeWidth={1.5} /> },
  { id: "matches", label: "Match results", icon: <GitBranch size={20} strokeWidth={1.5} /> },
  { id: "terms", label: "Terms received", icon: <Inbox size={20} strokeWidth={1.5} /> },
  { id: "completions", label: "Completions", icon: <CheckCircle2 size={20} strokeWidth={1.5} /> },
];

const LENDER_NAV: NavItem[] = [
  { id: "matched", label: "Matched cases", icon: <Inbox size={20} strokeWidth={1.5} /> },
  { id: "products", label: "My products", icon: <Building2 size={20} strokeWidth={1.5} /> },
  { id: "appetite", label: "Appetite settings", icon: <Zap size={20} strokeWidth={1.5} /> },
  { id: "performance", label: "Performance", icon: <TrendingUp size={20} strokeWidth={1.5} /> },
];

const ADMIN_NAV: NavItem[] = [
  { id: "orgs", label: "Organisations", icon: <Building2 size={20} strokeWidth={1.5} /> },
  { id: "scoring", label: "Scoring config", icon: <Sparkles size={20} strokeWidth={1.5} /> },
  { id: "commission", label: "Commission ledger", icon: <Receipt size={20} strokeWidth={1.5} /> },
  { id: "audit", label: "Audit logs", icon: <Shield size={20} strokeWidth={1.5} /> },
  { id: "users", label: "Users & roles", icon: <Users size={20} strokeWidth={1.5} /> },
];

const PORTAL_DEFAULT_SCREEN: Record<Portal, string> = {
  broker: "dashboard",
  lender: "matched",
  admin: "commission",
};

export function SpikeTour(): ReactElement {
  const [portal, setPortal] = useState<Portal>("broker");
  const [screen, setScreen] = useState<string>(PORTAL_DEFAULT_SCREEN.broker);

  const changePortal = (next: Portal): void => {
    setPortal(next);
    setScreen(PORTAL_DEFAULT_SCREEN[next]);
  };

  const renderScreen = (): ReactElement => {
    if (portal === "broker") {
      if (screen === "matches") return <MatchResults />;
      return <BrokerDashboard />;
    }
    if (portal === "lender") {
      return <LenderDashboard />;
    }
    return <AdminCommissionLedger />;
  };

  const nav = portal === "broker" ? BROKER_NAV : portal === "lender" ? LENDER_NAV : ADMIN_NAV;
  const userInitials = portal === "broker" ? "RB" : portal === "lender" ? "JL" : "AD";
  const userName =
    portal === "broker"
      ? "Rita Bridges (broker)"
      : portal === "lender"
        ? "Jordan Lee (lender)"
        : "Admin console";

  return (
    <>
      <header className="top-nav">
        <div className="top-nav__brand">
          <span className="top-nav__brand-mark">LA</span>
          LedgerArc
          <span
            style={{ color: "var(--slate-400)", fontSize: "var(--text-body-sm)", fontWeight: 400 }}
          >
            · preview tour
          </span>
        </div>
        <div className="top-nav__portal-switcher" role="tablist" aria-label="Switch portal">
          {(["broker", "lender", "admin"] as Portal[]).map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={p === portal}
              className={p === portal ? "is-active" : ""}
              onClick={() => changePortal(p)}
            >
              {p === "broker" ? "Broker" : p === "lender" ? "Lender" : "Admin"}
            </button>
          ))}
        </div>
        <div className="top-nav__user">
          {userName}
          <div className="top-nav__user-avatar">{userInitials}</div>
        </div>
      </header>

      <div className={`shell ${portal === "admin" ? "shell--admin" : ""}`}>
        <Sidebar
          variant={portal}
          items={nav}
          activeId={screen}
          onPick={setScreen}
          {...(portal === "admin" ? { groupTitle: "Platform admin" } : {})}
        />
        <main className="main">{renderScreen()}</main>
      </div>
    </>
  );
}
