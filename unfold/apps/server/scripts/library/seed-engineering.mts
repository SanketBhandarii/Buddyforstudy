// Seed the 7-department open-license Living Engineering textbook library + search index locally
// without requiring poppler/PDF downloads or paid AI quota.
// Run from apps/server: ./node_modules/.bin/tsx.cmd scripts/library/seed-engineering.mts
import '../../src/env.js';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { pageIdOf, type LibBook, type LibCatalog, type LibChapter, type LibDepartment, type LibFigure, type LibFigureKind, type LibPage, type LibSubject } from '@living-book/scene';
import { config } from '../../src/config.js';
import { embedTexts, EMBED_DIMS, normalize } from '../../src/embed.js';
import { bookFile, chapterFile, collectionCatalogFile, COLLECTIONS, pageFile } from '../../src/library/catalog.js';
import { libFiles } from '../../src/library/files.js';
import { catalog as catalogSchema, book as bookSchema, chapter as chapterSchema } from '../../src/library/ingest/schema.js';
import { buildDocs } from '../../src/search/builddocs.js';
import { quantize, writeIndex, type IxMeta } from '../../src/search/ixfile.js';
import { indexFiles } from '../../src/search/ixhome.js';

const W = 1000;
const H = 1400;
const FIG_BOX = { x: 0.08, y: 0.25, w: 0.84, h: 0.42 }; // normalized box matching the rendered diagram region

type SeedPageSpec = {
  n: number;
  printed: string;
  title: string;
  summary: string;
  concepts: string[];
  figure: {
    kind: LibFigureKind;
    label: string;
    caption: string;
    shows: string;
    concepts: string[];
    simIdea: string;
    svg: string;
  };
  bodyParagraphs: string[];
  equations?: string[];
};

type SeedBookSpec = {
  id: string;
  chapterTitle: string;
  chapterSummary: string;
  topics: string[];
  accent: string;
  accentDark: string;
  accentLight: string;
  pages: SeedPageSpec[];
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const BOOK_SEEDS: Record<string, SeedBookSpec> = {
  'peterson-davie-networks': {
    accent: '#1d4ed8', accentDark: '#172554', accentLight: '#dbeafe',
    chapterTitle: 'End-to-End Protocols (TCP)',
    chapterSummary: 'Reliable byte-stream transport, three-way handshake connection setup, sequence numbers, and sliding window flow control.',
    topics: ['TCP Three-Way Handshake', 'SYN and ACK Flags', 'Sliding Window', 'Congestion Avoidance'],
    pages: [
      {
        n: 1, printed: '142',
        title: 'TCP Three-Way Handshake Connection Establishment',
        summary: 'Explains how a TCP client and server synchronize initial sequence numbers using SYN, SYN-ACK, and ACK segments before data transfer.',
        concepts: ['TCP Three-Way Handshake', 'Sequence Numbers', 'SYN-ACK Exchange', 'State Transition'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 5.7',
          caption: 'Timeline of a TCP three-way handshake establishing synchronized sequence numbers between client and server.',
          shows: 'Packet exchange timeline showing client sending SYN(seq=x), server replying SYN-ACK(seq=y, ack=x+1), and client completing with ACK(ack=y+1) across state transitions.',
          concepts: ['TCP Handshake', 'SYN', 'SYN-ACK', 'ACK'],
          simIdea: 'Animate packets propagating along the client and server timelines as RTT and Initial Sequence Number x vary, toggling packet loss recovery.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <rect x="115" y="55" width="170" height="44" rx="8" fill="#1d4ed8"/>
            <text x="200" y="83" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="20" font-weight="bold">Client Host</text>
            <rect x="555" y="55" width="170" height="44" rx="8" fill="#0f766e"/>
            <text x="640" y="83" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="20" font-weight="bold">Server Host</text>
            <line x1="200" y1="100" x2="200" y2="515" stroke="#1e293b" stroke-width="4" stroke-dasharray="8 6"/>
            <line x1="640" y1="100" x2="640" y2="515" stroke="#1e293b" stroke-width="4" stroke-dasharray="8 6"/>
            <text x="108" y="135" text-anchor="end" fill="#475569" font-family="monospace" font-size="14" font-weight="bold">CLOSED</text>
            <text x="660" y="135" fill="#475569" font-family="monospace" font-size="14" font-weight="bold">LISTEN</text>
            <defs>
              <marker id="arrB" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,1 L11,6 L0,11 Z" fill="#1d4ed8"/></marker>
              <marker id="arrT" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,1 L11,6 L0,11 Z" fill="#0f766e"/></marker>
              <marker id="arrA" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,1 L11,6 L0,11 Z" fill="#b45309"/></marker>
            </defs>
            <line x1="205" y1="145" x2="632" y2="235" stroke="#1d4ed8" stroke-width="4" marker-end="url(#arrB)"/>
            <rect x="315" y="152" width="215" height="32" rx="6" fill="#dbeafe" stroke="#1d4ed8"/>
            <text x="422" y="173" text-anchor="middle" fill="#1e3a8a" font-family="monospace" font-size="15" font-weight="bold">1. SYN (Flags=SYN, Seq=x)</text>
            <text x="182" y="175" text-anchor="end" fill="#1d4ed8" font-family="monospace" font-size="14" font-weight="bold">SYN_SENT</text>
            <text x="658" y="242" fill="#0f766e" font-family="monospace" font-size="14" font-weight="bold">SYN_RCVD</text>
            <line x1="635" y1="265" x2="208" y2="365" stroke="#0f766e" stroke-width="4" marker-end="url(#arrT)"/>
            <rect x="285" y="286" width="270" height="32" rx="6" fill="#ccfbf1" stroke="#0f766e"/>
            <text x="420" y="307" text-anchor="middle" fill="#115e59" font-family="monospace" font-size="15" font-weight="bold">2. SYN-ACK (Seq=y, Ack=x+1)</text>
            <text x="182" y="375" text-anchor="end" fill="#15803d" font-family="monospace" font-size="14" font-weight="bold">ESTABLISHED</text>
            <line x1="205" y1="395" x2="632" y2="480" stroke="#b45309" stroke-width="4" marker-end="url(#arrA)"/>
            <rect x="308" y="405" width="225" height="32" rx="6" fill="#fef3c7" stroke="#b45309"/>
            <text x="420" y="426" text-anchor="middle" fill="#78350f" font-family="monospace" font-size="15" font-weight="bold">3. ACK (Seq=x+1, Ack=y+1)</text>
            <text x="658" y="486" fill="#15803d" font-family="monospace" font-size="14" font-weight="bold">ESTABLISHED</text>
            <text x="420" y="538" text-anchor="middle" fill="#334155" font-family="Arial,sans-serif" font-size="15">Full-duplex data transfer begins once both peers confirm Initial Sequence Numbers (ISNs)</text>
          `,
        },
        bodyParagraphs: [
          'The Transmission Control Protocol (TCP) provides a reliable, connection-oriented byte stream over an unreliable IP datagram layer. Before application bytes can flow in either direction, both endpoints must synchronize their sequence numbers and verify bidirectional reachability via a three-way handshake.',
          'First, the active opener (Client) transitions from CLOSED to SYN_SENT and transmits a segment carrying Flags=SYN with a pseudorandom 32-bit Initial Sequence Number Seq=x. Choosing an unpredictable ISN protects against delayed duplicate segments from earlier incarnations and sequence-prediction attacks.',
          'Second, the passive server in LISTEN state allocates a Transmission Control Block (TCB), transitions to SYN_RCVD, and sends a combined SYN-ACK segment: Seq=y (its own ISN) and Ack=x+1 (acknowledging receipt of client SYN). Finally, the client sends ACK (Ack=y+1) and both peers reach ESTABLISHED state after 1.5 RTT.',
        ],
        equations: ['Client ISN: Seq = x', 'Server Reply: Seq = y, Ack = x + 1', 'Handshake Time = 1.5 × RTT before first data byte (or 1 RTT pipelined)'],
      },
      {
        n: 2, printed: '148',
        title: 'TCP Sliding Window & Flow Control',
        summary: 'Demonstrates how the receiver advertised window (rwnd) limits unacknowledged bytes in flight to prevent buffer overflow.',
        concepts: ['Sliding Window', 'Flow Control', 'Advertised Window', 'Bandwidth-Delay Product'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 5.10',
          caption: 'Sender byte stream partitioned into acknowledged, in-flight usable window, and future unsent frames.',
          shows: 'TCP sliding window pointer layout showing LastByteAcked, LastByteSent, EffectiveWindow, and MaxSendBuffer capacity.',
          concepts: ['Sliding Window', 'rwnd', 'LastByteSent'],
          simIdea: 'Move sender window slider across byte indices as ACKs return and vary Bandwidth-Delay Product and receiver buffer size.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="80" text-anchor="middle" fill="#0f172a" font-family="Arial,sans-serif" font-size="22" font-weight="bold">TCP Sender Sliding Window Buffer</text>
            <rect x="75" y="170" width="175" height="110" fill="#dcfce7" stroke="#16a34a" stroke-width="3"/>
            <text x="162" y="218" text-anchor="middle" fill="#14532d" font-family="Arial,sans-serif" font-size="16" font-weight="bold">Sent &amp; ACKed</text>
            <text x="162" y="245" text-anchor="middle" fill="#166534" font-family="monospace" font-size="14">Bytes 1..2048</text>
            <rect x="250" y="170" width="180" height="110" fill="#dbeafe" stroke="#1d4ed8" stroke-width="3"/>
            <text x="340" y="218" text-anchor="middle" fill="#1e3a8a" font-family="Arial,sans-serif" font-size="16" font-weight="bold">Sent, UnACKed</text>
            <text x="340" y="245" text-anchor="middle" fill="#1d4ed8" font-family="monospace" font-size="14">In Flight (2049..4096)</text>
            <rect x="430" y="170" width="160" height="110" fill="#fef3c7" stroke="#d97706" stroke-width="3"/>
            <text x="510" y="218" text-anchor="middle" fill="#78350f" font-family="Arial,sans-serif" font-size="16" font-weight="bold">Usable Now</text>
            <text x="510" y="245" text-anchor="middle" fill="#92400e" font-family="monospace" font-size="14">4097..6144</text>
            <rect x="590" y="170" width="175" height="110" fill="#f1f5f9" stroke="#64748b" stroke-width="2" stroke-dasharray="6 4"/>
            <text x="677" y="218" text-anchor="middle" fill="#475569" font-family="Arial,sans-serif" font-size="16" font-weight="bold">Blocked (Wait)</text>
            <text x="677" y="245" text-anchor="middle" fill="#64748b" font-family="monospace" font-size="14">&gt; LastByteAcked + rwnd</text>
            <path d="M250 325 L250 355 L590 355 L590 325" fill="none" stroke="#1d4ed8" stroke-width="3"/>
            <text x="420" y="388" text-anchor="middle" fill="#1e3a8a" font-family="Arial,sans-serif" font-size="18" font-weight="bold">Advertised Window (W = min(rwnd, cwnd) = 4096 B)</text>
            <text x="420" y="455" text-anchor="middle" fill="#334155" font-family="monospace" font-size="17">EffectiveWindow = AdvertisedWindow - (LastByteSent - LastByteAcked)</text>
            <text x="420" y="495" text-anchor="middle" fill="#475569" font-family="Arial,sans-serif" font-size="16">To keep the pipe full: W &gt;= Bandwidth × RTT (BDP)</text>
          `,
        },
        bodyParagraphs: [
          'Unlike stop-and-wait ARQ, sliding window protocols keep multiple segments in flight simultaneously so link utilization remains high even on large bandwidth-delay product (BDP) paths. The TCP receiver advertises its remaining buffer space via the 16-bit Window Size header field.',
          'The sender maintains the invariant LastByteSent - LastByteAcked <= EffectiveWindow, advancing the left edge whenever cumulative acknowledgments confirm contiguous data arrival.',
        ],
        equations: ['EffectiveWindow = W - (LastByteSent - LastByteAcked)', 'Optimal Throughput = W / RTT'],
      },
    ],
  },
  'hailperin-operating-systems': {
    accent: '#0f766e', accentDark: '#134e4a', accentLight: '#ccfbf1',
    chapterTitle: 'Threads, Scheduling & State Transitions',
    chapterSummary: 'Operating system process/thread lifecycle, preemptive context switching, and virtual memory paging.',
    topics: ['Process Lifecycle', 'Preemptive Scheduling', 'Context Switch', 'Page Tables'],
    pages: [
      {
        n: 1, printed: '38',
        title: 'OS Process State Transition Diagram',
        summary: 'Shows how user processes transition between New, Ready, Running, Blocked (Waiting), and Terminated states.',
        concepts: ['Process Control Block', 'Ready Queue', 'I/O Blocking', 'Preemptive Scheduling'],
        figure: {
          kind: 'flowchart',
          label: 'Fig. 3.2',
          caption: 'Finite-state model of a process or kernel thread under preemptive multitasking.',
          shows: 'Five process states (New, Ready, Running, Waiting/Blocked, Terminated) connected by scheduler dispatch, timer interrupt, I/O wait, and completion transitions.',
          concepts: ['Process States', 'Dispatcher', 'Interrupt'],
          simIdea: 'Simulate active threads transitioning through queues as CPU quantum and I/O request rate change.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <defs><marker id="arrOS" markerWidth="11" markerHeight="11" refX="9" refY="5.5" orient="auto"><path d="M0,1 L10,5.5 L0,10 Z" fill="#0f766e"/></marker></defs>
            <ellipse cx="120" cy="240" rx="68" ry="38" fill="#e2e8f0" stroke="#475569" stroke-width="3"/><text x="120" y="246" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold">New</text>
            <rect x="245" y="200" width="145" height="80" rx="12" fill="#ccfbf1" stroke="#0f766e" stroke-width="3"/><text x="317" y="246" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold" fill="#134e4a">Ready</text>
            <rect x="490" y="200" width="150" height="80" rx="12" fill="#dbeafe" stroke="#1d4ed8" stroke-width="3"/><text x="565" y="246" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold" fill="#1e3a8a">Running</text>
            <rect x="370" y="385" width="160" height="80" rx="12" fill="#fef3c7" stroke="#d97706" stroke-width="3"/><text x="450" y="431" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold" fill="#78350f">Blocked (I/O)</text>
            <ellipse cx="725" cy="240" rx="62" ry="38" fill="#fee2e2" stroke="#dc2626" stroke-width="3"/><text x="725" y="246" text-anchor="middle" font-family="Arial" font-size="17" font-weight="bold" fill="#991b1b">Exit</text>
            <line x1="188" y1="240" x2="236" y2="240" stroke="#0f766e" stroke-width="3" marker-end="url(#arrOS)"/>
            <path d="M390 220 Q440 165 482 214" fill="none" stroke="#0f766e" stroke-width="3" marker-end="url(#arrOS)"/>
            <text x="438" y="175" text-anchor="middle" font-family="Arial" font-size="14" font-weight="bold">Dispatch</text>
            <path d="M490 264 Q440 315 398 270" fill="none" stroke="#1d4ed8" stroke-width="3" marker-end="url(#arrOS)"/>
            <text x="440" y="318" text-anchor="middle" font-family="Arial" font-size="14">Timer Preempt</text>
            <line x1="565" y1="280" x2="500" y2="380" stroke="#d97706" stroke-width="3" marker-end="url(#arrOS)"/>
            <text x="572" y="345" font-family="Arial" font-size="14">I/O Wait</text>
            <line x1="395" y1="385" x2="320" y2="288" stroke="#15803d" stroke-width="3" marker-end="url(#arrOS)"/>
            <text x="315" y="345" text-anchor="end" font-family="Arial" font-size="14">I/O Done</text>
            <line x1="640" y1="240" x2="657" y2="240" stroke="#dc2626" stroke-width="3" marker-end="url(#arrOS)"/>
          `,
        },
        bodyParagraphs: [
          'The operating system kernel multiplexes finite CPU cores across many concurrent threads using the Ready Queue and timer interrupts. A Process Control Block (PCB) preserves general-purpose registers, program counter, and page table pointers across context switches.',
          'When a running thread invokes a blocking system call (e.g., disk read or socket recv), it yields the CPU cleanly and transitions to Blocked until the hardware interrupt service routine re-enqueues it into Ready.',
        ],
        equations: ['Turnaround Time = Completion - Arrival', 'CPU Utilization = 1 - p^n (for n processes with I/O wait fraction p)'],
      },
    ],
  },
  'watt-database-design': {
    accent: '#7c3aed', accentDark: '#4c1d95', accentLight: '#ede9fe',
    chapterTitle: 'Relational Algebra, B+ Trees & Indexing',
    chapterSummary: 'Balanced multi-way search trees, block I/O complexity, and ACID transaction isolation.',
    topics: ['B+ Tree Indexing', 'Range Queries', 'BCNF Normalization', 'ACID Transactions'],
    pages: [
      {
        n: 1, printed: '94',
        title: 'B+ Tree Multi-Level Disk Index',
        summary: 'Illustrates internal routing keys, doubly linked leaf pages for range scans, and O(log_B N) disk block lookups.',
        concepts: ['B+ Tree', 'Leaf Linked List', 'Fanout Factor', 'Query Optimization'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 9.4',
          caption: 'A height-2 B+ tree index with internal routing keys and linked leaf buckets.',
          shows: 'Root internal node routing keys [30 | 60] pointing to three leaf blocks linked sequentially for range scans.',
          concepts: ['B+ Tree', 'Leaf Blocks', 'Search Key'],
          simIdea: 'Trace search key lookup and sequential range scan traversal while varying tree branching factor.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="78" text-anchor="middle" fill="#4c1d95" font-family="Arial" font-size="22" font-weight="bold">B+ Tree Index Structure (Order m = 3)</text>
            <rect x="330" y="120" width="180" height="56" rx="8" fill="#ede9fe" stroke="#7c3aed" stroke-width="3"/>
            <line x1="420" y1="120" x2="420" y2="176" stroke="#7c3aed" stroke-width="2"/>
            <text x="375" y="155" text-anchor="middle" font-family="monospace" font-size="20" font-weight="bold">30</text>
            <text x="465" y="155" text-anchor="middle" font-family="monospace" font-size="20" font-weight="bold">60</text>
            <defs><marker id="arrDB" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,1 L9,5 L0,9 Z" fill="#7c3aed"/></marker></defs>
            <line x1="345" y1="176" x2="175" y2="292" stroke="#7c3aed" stroke-width="3" marker-end="url(#arrDB)"/>
            <line x1="420" y1="176" x2="420" y2="292" stroke="#7c3aed" stroke-width="3" marker-end="url(#arrDB)"/>
            <line x1="495" y1="176" x2="665" y2="292" stroke="#7c3aed" stroke-width="3" marker-end="url(#arrDB)"/>
            <rect x="75" y="300" width="185" height="65" rx="8" fill="#dcfce7" stroke="#15803d" stroke-width="3"/>
            <text x="167" y="339" text-anchor="middle" font-family="monospace" font-size="18" font-weight="bold">12 | 21 | 28</text>
            <rect x="327" y="300" width="185" height="65" rx="8" fill="#dcfce7" stroke="#15803d" stroke-width="3"/>
            <text x="420" y="339" text-anchor="middle" font-family="monospace" font-size="18" font-weight="bold">30 | 44 | 55</text>
            <rect x="580" y="300" width="185" height="65" rx="8" fill="#dcfce7" stroke="#15803d" stroke-width="3"/>
            <text x="672" y="339" text-anchor="middle" font-family="monospace" font-size="18" font-weight="bold">60 | 72 | 89</text>
            <line x1="262" y1="332" x2="320" y2="332" stroke="#15803d" stroke-width="3" marker-end="url(#arrDB)"/>
            <line x1="514" y1="332" x2="572" y2="332" stroke="#15803d" stroke-width="3" marker-end="url(#arrDB)"/>
            <text x="420" y="450" text-anchor="middle" fill="#334155" font-family="Arial" font-size="17">Leaf blocks store all record pointers and form a linked list for fast BETWEEN queries</text>
            <text x="420" y="490" text-anchor="middle" fill="#4c1d95" font-family="monospace" font-size="16">Tree Height h &lt;= ceil(log_{B/2}(N)) = 3 for 10M rows at fanout B=200</text>
          `,
        },
        bodyParagraphs: [
          'Relational database engines organize primary and secondary indexes using B+ trees because high fanout (typically 100 to 500 keys per 4 KB or 8 KB page) keeps tree height to 3 or 4 disk reads even across tens of millions of tuples.',
          'Because only routing separator keys live in internal nodes while all tuple pointers reside in doubly linked leaf blocks, range predicates (WHERE key BETWEEN 30 AND 72) descend once and scan sequentially.',
        ],
        equations: ['Max Keys per Internal Node = m - 1', 'Height h = O(log_F(N))'],
      },
    ],
  },
  'morin-open-data-structures': {
    accent: '#0369a1', accentDark: '#0c4a6e', accentLight: '#e0f2fe',
    chapterTitle: 'Balanced Binary Search Trees',
    chapterSummary: 'Tree rotations, invariant height bounds, amortized rebuilds, and Red-Black / AVL search structures.',
    topics: ['AVL Rotations', 'Binary Search Tree', 'Asymptotic Complexity', 'Heaps'],
    pages: [
      {
        n: 1, printed: '76',
        title: 'AVL Right Rotation & Balance Factor',
        summary: 'Demonstrates how single right rotation restores the |h_L - h_R| <= 1 AVL invariant while preserving inorder sorted order.',
        concepts: ['AVL Tree', 'Tree Rotation', 'Balance Factor', 'O(log n) Search'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 6.3',
          caption: 'Right rotation restoring balance at unbalanced node z without violating BST key ordering.',
          shows: 'Before and after tree transformation rotating left-heavy node z right into new subtree root y with subtrees A, B, and C.',
          concepts: ['Tree Rotation', 'AVL Invariant', 'Binary Search Tree'],
          simIdea: 'Step through a right rotation interactively and toggle balance factor thresholds.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="200" y="80" text-anchor="middle" fill="#991b1b" font-family="Arial" font-size="20" font-weight="bold">Before (Left-Heavy, bf = +2)</text>
            <circle cx="220" cy="145" r="28" fill="#fee2e2" stroke="#dc2626" stroke-width="3"/><text x="220" y="152" text-anchor="middle" font-family="monospace" font-size="20" font-weight="bold">z</text>
            <circle cx="145" cy="240" r="28" fill="#dbeafe" stroke="#1d4ed8" stroke-width="3"/><text x="145" y="247" text-anchor="middle" font-family="monospace" font-size="20" font-weight="bold">y</text>
            <polygon points="295,215 265,280 325,280" fill="#e2e8f0" stroke="#475569" stroke-width="2"/><text x="295" y="268" text-anchor="middle" font-family="monospace" font-size="16">C</text>
            <polygon points="80,330 50,395 110,395" fill="#e2e8f0" stroke="#475569" stroke-width="2"/><text x="80" y="383" text-anchor="middle" font-family="monospace" font-size="16">A</text>
            <polygon points="210,330 180,395 240,395" fill="#e2e8f0" stroke="#475569" stroke-width="2"/><text x="210" y="383" text-anchor="middle" font-family="monospace" font-size="16">B</text>
            <line x1="200" y1="165" x2="165" y2="218" stroke="#334155" stroke-width="3"/>
            <line x1="240" y1="165" x2="290" y2="215" stroke="#334155" stroke-width="3"/>
            <line x1="125" y1="262" x2="85" y2="330" stroke="#334155" stroke-width="3"/>
            <line x1="165" y1="262" x2="205" y2="330" stroke="#334155" stroke-width="3"/>
            <text x="415" y="255" text-anchor="middle" fill="#0369a1" font-family="Arial" font-size="22" font-weight="bold">--&gt; Right Rotate(z)</text>
            <text x="640" y="80" text-anchor="middle" fill="#15803d" font-family="Arial" font-size="20" font-weight="bold">After (Balanced, bf = 0)</text>
            <circle cx="620" cy="145" r="28" fill="#dbeafe" stroke="#1d4ed8" stroke-width="3"/><text x="620" y="152" text-anchor="middle" font-family="monospace" font-size="20" font-weight="bold">y</text>
            <polygon points="535,215 505,280 565,280" fill="#e2e8f0" stroke="#475569" stroke-width="2"/><text x="535" y="268" text-anchor="middle" font-family="monospace" font-size="16">A</text>
            <circle cx="700" cy="240" r="28" fill="#dcfce7" stroke="#15803d" stroke-width="3"/><text x="700" y="247" text-anchor="middle" font-family="monospace" font-size="20" font-weight="bold">z</text>
            <polygon points="635,330 605,395 665,395" fill="#e2e8f0" stroke="#475569" stroke-width="2"/><text x="635" y="383" text-anchor="middle" font-family="monospace" font-size="16">B</text>
            <polygon points="765,330 735,395 795,395" fill="#e2e8f0" stroke="#475569" stroke-width="2"/><text x="765" y="383" text-anchor="middle" font-family="monospace" font-size="16">C</text>
            <line x1="600" y1="165" x2="545" y2="215" stroke="#334155" stroke-width="3"/>
            <line x1="640" y1="165" x2="682" y2="218" stroke="#334155" stroke-width="3"/>
            <line x1="680" y1="262" x2="640" y2="330" stroke="#334155" stroke-width="3"/>
            <line x1="720" y1="262" x2="760" y2="330" stroke="#334155" stroke-width="3"/>
            <text x="420" y="485" text-anchor="middle" fill="#334155" font-family="monospace" font-size="17">Inorder preserved: A &lt; y &lt; B &lt; z &lt; C | Max Height h &lt; 1.44 log2(n)</text>
          `,
        },
        bodyParagraphs: [
          'Unbalanced binary search trees degrade to O(n) lookup time on sorted insertions. Self-balancing trees enforce structural height invariants after every insertion or deletion using O(1) pointer rotations.',
          'During a right rotation on z, node y ascends to become subtree root while subtree B (whose keys lie strictly between y and z) reattaches as the left child of z.',
        ],
        equations: ['Balance(v) = height(v.left) - height(v.right)', 'h <= 1.44 * log2(n + 2) - 0.328'],
      },
    ],
  },
  'openstax-intro-cs': {
    accent: '#2563eb', accentDark: '#1e3a8a', accentLight: '#dbeafe',
    chapterTitle: 'Processor Architecture & Instruction Pipelining',
    chapterSummary: 'Five-stage RISC pipeline (IF, ID, EX, MEM, WB), pipeline registers, hazards, and forwarding.',
    topics: ['5-Stage Pipeline', 'Datapath & Control', 'Data Hazards', 'Clock Frequency'],
    pages: [
      {
        n: 1, printed: '112',
        title: 'Five-Stage RISC Pipelined Datapath',
        summary: 'Splits instruction execution across Fetch, Decode, Execute, Memory, and Writeback stages separated by clocked pipeline registers.',
        concepts: ['Instruction Pipeline', 'Throughput', 'Speedup', 'Pipeline Hazard'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 4.8',
          caption: 'Classic five-stage instruction pipeline overlapping five independent instructions concurrently.',
          shows: 'Five horizontal stages (IF, ID, EX, MEM, WB) connected in series with inter-stage flip-flop registers and data forwarding mux path.',
          concepts: ['IF-ID-EX-MEM-WB', 'Forwarding', 'Clock Cycle'],
          simIdea: 'Step instructions cycle-by-cycle through the 5 pipeline stages and toggle forwarding vs stall cycles.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="80" text-anchor="middle" fill="#1e3a8a" font-family="Arial" font-size="22" font-weight="bold">5-Stage RISC Instruction Pipeline</text>
            <rect x="70" y="185" width="110" height="120" rx="10" fill="#dbeafe" stroke="#2563eb" stroke-width="3"/><text x="125" y="238" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold">IF</text><text x="125" y="268" text-anchor="middle" font-family="Arial" font-size="14">Fetch</text>
            <rect x="215" y="185" width="110" height="120" rx="10" fill="#e0e7ff" stroke="#4f46e5" stroke-width="3"/><text x="270" y="238" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold">ID</text><text x="270" y="268" text-anchor="middle" font-family="Arial" font-size="14">Decode</text>
            <rect x="360" y="185" width="110" height="120" rx="10" fill="#ccfbf1" stroke="#0d9488" stroke-width="3"/><text x="415" y="238" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold">EX</text><text x="415" y="268" text-anchor="middle" font-family="Arial" font-size="14">ALU</text>
            <rect x="505" y="185" width="110" height="120" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="3"/><text x="560" y="238" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold">MEM</text><text x="560" y="268" text-anchor="middle" font-family="Arial" font-size="14">Memory</text>
            <rect x="650" y="185" width="110" height="120" rx="10" fill="#dcfce7" stroke="#16a34a" stroke-width="3"/><text x="705" y="238" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold">WB</text><text x="705" y="268" text-anchor="middle" font-family="Arial" font-size="14">Writeback</text>
            <rect x="193" y="165" width="10" height="160" fill="#334155"/>
            <rect x="338" y="165" width="10" height="160" fill="#334155"/>
            <rect x="483" y="165" width="10" height="160" fill="#334155"/>
            <rect x="628" y="165" width="10" height="160" fill="#334155"/>
            <path d="M560 185 L560 130 L415 130 L415 180" fill="none" stroke="#dc2626" stroke-width="3" stroke-dasharray="6 4"/>
            <text x="487" y="118" text-anchor="middle" fill="#dc2626" font-family="Arial" font-size="15" font-weight="bold">Data Forwarding Path (Bypass)</text>
            <text x="420" y="420" text-anchor="middle" fill="#334155" font-family="monospace" font-size="17">Ideal CPI = 1.0 | Speedup = k stages when pipeline stalls = 0</text>
            <text x="420" y="465" text-anchor="middle" fill="#475569" font-family="Arial" font-size="16">Pipelining increases instruction throughput, not single-instruction latency.</text>
          `,
        },
        bodyParagraphs: [
          'Instruction pipelining allows a CPU to execute up to five instructions in parallel by partitioning datapath combinational logic into balanced clocked stages.',
          'Read-after-write (RAW) data dependencies are resolved without stalling in ALU-to-ALU chains via hardware bypass multiplexers connecting EX/MEM outputs directly back into the ALU operand inputs.',
        ],
        equations: ['CPI_actual = 1 + Stall_cycles_per_instruction', 'Clock Period T_clk >= max_i(T_stage_i) + T_setup'],
      },
    ],
  },
  'openstax-data-science': {
    accent: '#9333ea', accentDark: '#581c87', accentLight: '#f3e8ff',
    chapterTitle: 'Search Algorithms & Gradient Optimization',
    chapterSummary: 'Informed heuristic search (A*), gradient descent convergence, and supervised regression models.',
    topics: ['Gradient Descent', 'Learning Rate', 'Loss Function', 'A* Search'],
    pages: [
      {
        n: 1, printed: '214',
        title: 'Gradient Descent on a Convex Loss Surface',
        summary: 'Visualizes iterative parameter updates moving opposite the gradient of MSE loss toward the global minimum.',
        concepts: ['Gradient Descent', 'Learning Rate', 'Convex Optimization', 'Convergence'],
        figure: {
          kind: 'graph',
          label: 'Fig. 7.12',
          caption: 'Gradient descent trajectory down a parabolic cost function J(theta) showing optimal vs oversized step sizes.',
          shows: 'Convex cost parabola J(theta) versus weight theta with tangent slope arrow showing step theta_next = theta - alpha * grad(J).',
          concepts: ['Cost Function', 'Learning Rate', 'Gradient'],
          simIdea: 'Adjust learning rate alpha and initial weight theta_0 to observe convergence speed vs divergence.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <line x1="120" y1="450" x2="740" y2="450" stroke="#334155" stroke-width="3"/>
            <line x1="120" y1="90" x2="120" y2="450" stroke="#334155" stroke-width="3"/>
            <text x="720" y="482" font-family="Arial" font-size="18" font-weight="bold">Parameter theta</text>
            <text x="105" y="110" text-anchor="end" font-family="Arial" font-size="18" font-weight="bold">J(theta)</text>
            <path d="M170 120 Q430 680 690 120" fill="none" stroke="#9333ea" stroke-width="5"/>
            <circle cx="220" cy="215" r="9" fill="#dc2626"/>
            <circle cx="290" cy="312" r="9" fill="#ea580c"/>
            <circle cx="360" cy="378" r="9" fill="#d97706"/>
            <circle cx="430" cy="400" r="10" fill="#16a34a"/>
            <defs><marker id="arrGD" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,1 L9,5 L0,9 Z" fill="#dc2626"/></marker></defs>
            <line x1="224" y1="222" x2="282" y2="302" stroke="#dc2626" stroke-width="3" marker-end="url(#arrGD)"/>
            <line x1="296" y1="319" x2="351" y2="371" stroke="#ea580c" stroke-width="3" marker-end="url(#arrGD)"/>
            <line x1="366" y1="382" x2="418" y2="397" stroke="#d97706" stroke-width="3" marker-end="url(#arrGD)"/>
            <text x="430" y="432" text-anchor="middle" fill="#15803d" font-family="Arial" font-size="16" font-weight="bold">Global Minimum (dJ/dtheta = 0)</text>
            <text x="530" y="210" fill="#581c87" font-family="monospace" font-size="17">theta_{t+1} = theta_t - alpha * dJ/dtheta</text>
            <text x="530" y="245" fill="#475569" font-family="Arial" font-size="15">Too large alpha -&gt; overshoot &amp; diverge</text>
          `,
        },
        bodyParagraphs: [
          'First-order gradient descent updates model weights iteratively opposite the partial derivative of the empirical loss function.',
          'The hyperparameter alpha (learning rate) governs stability: values exceeding 2 / L (where L is the Lipschitz constant of the gradient) cause oscillations that grow without bound.',
        ],
        equations: ['theta_{t+1} = theta_t - alpha * grad J(theta_t)', 'J(theta) = (1 / 2m) * sum((h_theta(x_i) - y_i)^2)'],
      },
    ],
  },
  'bourgeois-info-systems': {
    accent: '#0284c7', accentDark: '#075985', accentLight: '#e0f2fe',
    chapterTitle: 'Web Architecture, REST APIs & TLS Security',
    chapterSummary: 'Client-server three-tier architecture, stateless REST services, and public-key TLS transport encryption.',
    topics: ['Three-Tier Web Architecture', 'Load Balancing', 'TLS Encryption', 'Microservices'],
    pages: [
      {
        n: 1, printed: '64',
        title: 'Three-Tier Web Application Architecture & Load Balancing',
        summary: 'Separates browser presentation, horizontally scaled stateless application servers, and replicated database storage.',
        concepts: ['Load Balancer', 'Stateless API', 'Presentation Tier', 'Database Replication'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 4.2',
          caption: 'Horizontally scaled three-tier web stack routing HTTPS traffic through a reverse proxy.',
          shows: 'Browser clients connecting over HTTPS through a Load Balancer to Stateless App Servers and a Primary/Replica Database cluster.',
          concepts: ['Load Balancer', 'Three-Tier Architecture', 'HTTPS'],
          simIdea: 'Vary incoming request RPS and toggle app server replicas to inspect per-node utilization and latency.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#075985" font-family="Arial" font-size="22" font-weight="bold">Three-Tier Web System Architecture</text>
            <rect x="65" y="185" width="130" height="140" rx="12" fill="#e0f2fe" stroke="#0284c7" stroke-width="3"/><text x="130" y="245" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold">Client Tier</text><text x="130" y="275" text-anchor="middle" font-family="Arial" font-size="14">React SPA / Mobile</text>
            <rect x="255" y="210" width="125" height="90" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="3"/><text x="317" y="250" text-anchor="middle" font-family="Arial" font-size="16" font-weight="bold">TLS Proxy</text><text x="317" y="275" text-anchor="middle" font-family="Arial" font-size="13">Load Balancer</text>
            <rect x="440" y="135" width="145" height="65" rx="10" fill="#dcfce7" stroke="#16a34a" stroke-width="3"/><text x="512" y="173" text-anchor="middle" font-family="Arial" font-size="16" font-weight="bold">API Node 1</text>
            <rect x="440" y="222" width="145" height="65" rx="10" fill="#dcfce7" stroke="#16a34a" stroke-width="3"/><text x="512" y="260" text-anchor="middle" font-family="Arial" font-size="16" font-weight="bold">API Node 2</text>
            <rect x="440" y="309" width="145" height="65" rx="10" fill="#dcfce7" stroke="#16a34a" stroke-width="3"/><text x="512" y="347" text-anchor="middle" font-family="Arial" font-size="16" font-weight="bold">API Node 3</text>
            <rect x="640" y="190" width="130" height="130" rx="12" fill="#ede9fe" stroke="#7c3aed" stroke-width="3"/><text x="705" y="248" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold">Data Tier</text><text x="705" y="278" text-anchor="middle" font-family="Arial" font-size="14">SQL + Read Cache</text>
            <line x1="195" y1="255" x2="255" y2="255" stroke="#334155" stroke-width="3"/>
            <line x1="380" y1="255" x2="440" y2="167" stroke="#334155" stroke-width="3"/>
            <line x1="380" y1="255" x2="440" y2="255" stroke="#334155" stroke-width="3"/>
            <line x1="380" y1="255" x2="440" y2="341" stroke="#334155" stroke-width="3"/>
            <line x1="585" y1="167" x2="640" y2="235" stroke="#334155" stroke-width="3"/>
            <line x1="585" y1="255" x2="640" y2="255" stroke="#334155" stroke-width="3"/>
            <line x1="585" y1="341" x2="640" y2="275" stroke="#334155" stroke-width="3"/>
            <text x="420" y="465" text-anchor="middle" fill="#334155" font-family="Arial" font-size="16">Stateless REST handlers enable linear horizontal scaling behind TLS termination.</text>
          `,
        },
        bodyParagraphs: [
          'Modern enterprise web applications decouple UI rendering, business logic, and persistent data storage into three logical tiers so security policies and scaling bottlenecks can be managed independently.',
          'Terminating TLS at a layer-7 reverse proxy offloads symmetric cipher work and distributes incoming HTTP requests across stateless compute instances.',
        ],
        equations: ['Availability = 1 - (1 - A_node)^k for k redundant replicas'],
      },
    ],
  },
  'moore-mechanics-map': {
    accent: '#b45309', accentDark: '#78350f', accentLight: '#fef3c7',
    chapterTitle: 'Statics: Rigid-Body Equilibrium & Free-Body Diagrams',
    chapterSummary: 'Force-vector decomposition, moments about a point, and static friction on inclined planes.',
    topics: ['Free-Body Diagram', 'Static Equilibrium', 'Coulomb Friction', 'Torque & Moment'],
    pages: [
      {
        n: 1, printed: '52',
        title: 'Inclined Plane Free-Body Diagram & Static Friction',
        summary: 'Resolves weight mg into parallel and perpendicular components to determine the normal reaction N and limiting friction mu_s N.',
        concepts: ['Free-Body Diagram', 'Normal Force', 'Static Friction', 'Equilibrium'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 4.3',
          caption: 'Block of mass m on an inclined plane at angle theta with resolved weight components.',
          shows: 'Force vectors on a block resting on a slope at angle theta: Normal force N, static friction f_s up-slope, and weight mg decomposed into mg sin(theta) and mg cos(theta).',
          concepts: ['Free-Body Diagram', 'Normal Force', 'Inclined Plane'],
          simIdea: 'Vary ramp angle theta and static friction coefficient mu_s to observe slip threshold tan(theta) > mu_s.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <polygon points="120,460 720,460 720,175" fill="#e2e8f0" stroke="#334155" stroke-width="3"/>
            <text x="225" y="445" font-family="Arial" font-size="20" font-weight="bold">theta = 30°</text>
            <g transform="translate(450,303) rotate(-25.4)">
              <rect x="-55" y="-62" width="110" height="62" rx="6" fill="#fef3c7" stroke="#b45309" stroke-width="3"/>
              <text x="0" y="-26" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold">m</text>
              <line x1="0" y1="-31" x2="0" y2="-145" stroke="#0f766e" stroke-width="4"/>
              <text x="12" y="-128" fill="#0f766e" font-family="Arial" font-size="18" font-weight="bold">N = mg cos(theta)</text>
              <line x1="0" y1="-31" x2="125" y2="-31" stroke="#dc2626" stroke-width="4"/>
              <text x="132" y="-25" fill="#dc2626" font-family="Arial" font-size="18" font-weight="bold">f_s &lt;= mu_s N</text>
            </g>
            <line x1="450" y1="276" x2="450" y2="435" stroke="#1d4ed8" stroke-width="4"/>
            <text x="462" y="410" fill="#1d4ed8" font-family="Arial" font-size="18" font-weight="bold">W = mg</text>
            <text x="420" y="520" text-anchor="middle" fill="#334155" font-family="monospace" font-size="17">Slip begins when: mg sin(theta) &gt; mu_s * mg cos(theta)  =&gt;  tan(theta) &gt; mu_s</text>
          `,
        },
        bodyParagraphs: [
          'Aligning the coordinate axes parallel and perpendicular to the inclined surface simplifies Newtons static equilibrium equations Sum(Fx)=0 and Sum(Fy)=0.',
          'As slope angle theta increases, the downslope driving component mg sin(theta) increases while normal reaction N = mg cos(theta) shrinks until incipient motion at theta_crit = arctan(mu_s).',
        ],
        equations: ['N = m g cos(theta)', 'f_s,max = mu_s N', 'theta_crit = arctan(mu_s)'],
      },
    ],
  },
  'cleynen-thermodynamics': {
    accent: '#dc2626', accentDark: '#7f1d1d', accentLight: '#fee2e2',
    chapterTitle: 'The Second Law & Carnot Heat Engine Cycles',
    chapterSummary: 'Reversible adiabatic and isothermal processes, P-V indicator work, and Carnot thermal efficiency limit.',
    topics: ['Carnot Cycle', 'Thermal Efficiency', 'Entropy', 'Isothermal Expansion'],
    pages: [
      {
        n: 1, printed: '188',
        title: 'The Carnot Cycle on a P-V Diagram',
        summary: 'Plots two isothermal and two isentropic processes enclosing net cyclic work W_net between reservoirs T_H and T_C.',
        concepts: ['Carnot Efficiency', 'Isothermal', 'Adiabatic', 'Work Output'],
        figure: {
          kind: 'graph',
          label: 'Fig. 6.9',
          caption: 'Reversible Carnot heat engine P-V loop enclosed between two isotherms T_H and T_C.',
          shows: 'Pressure-Volume (P-V) closed cycle 1->2 isothermal expansion at T_H, 2->3 adiabatic expansion, 3->4 isothermal compression at T_C, 4->1 adiabatic compression.',
          concepts: ['Carnot Cycle', 'P-V Diagram', 'Thermal Efficiency'],
          simIdea: 'Vary hot reservoir T_H and cold sink T_C temperatures to recompute cycle efficiency eta = 1 - T_C/T_H.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <line x1="120" y1="450" x2="730" y2="450" stroke="#334155" stroke-width="3"/>
            <line x1="120" y1="80" x2="120" y2="450" stroke="#334155" stroke-width="3"/>
            <text x="720" y="485" font-family="Arial" font-size="18" font-weight="bold">Volume V (m³)</text>
            <text x="108" y="100" text-anchor="end" font-family="Arial" font-size="18" font-weight="bold">P (kPa)</text>
            <path d="M210,145 Q315,215 440,235 Q530,320 620,380 Q460,365 340,325 Q270,245 210,145 Z" fill="#fee2e2" stroke="#dc2626" stroke-width="4"/>
            <circle cx="210" cy="145" r="7" fill="#7f1d1d"/><text x="195" y="135" font-weight="bold" font-size="17">1</text>
            <circle cx="440" cy="235" r="7" fill="#7f1d1d"/><text x="452" y="226" font-weight="bold" font-size="17">2</text>
            <circle cx="620" cy="380" r="7" fill="#7f1d1d"/><text x="635" y="386" font-weight="bold" font-size="17">3</text>
            <circle cx="340" cy="325" r="7" fill="#7f1d1d"/><text x="318" y="340" font-weight="bold" font-size="17">4</text>
            <text x="340" y="180" fill="#dc2626" font-family="Arial" font-size="15" font-weight="bold">Q_H at T_H (Isothermal)</text>
            <text x="415" y="290" text-anchor="middle" fill="#7f1d1d" font-family="Arial" font-size="18" font-weight="bold">W_net = Q_H - Q_C</text>
            <text x="460" y="395" fill="#1d4ed8" font-family="Arial" font-size="15" font-weight="bold">Q_C rejected at T_C</text>
            <text x="420" y="520" text-anchor="middle" fill="#334155" font-family="monospace" font-size="18">eta_Carnot = 1 - (T_C / T_H)  [Absolute Kelvin temperatures]</text>
          `,
        },
        bodyParagraphs: [
          'Carnot demonstrated that no cyclic engine operating between two thermal reservoirs at temperatures T_H and T_C can surpass the efficiency of a totally reversible Carnot engine.',
          'Net work W_net produced per cycle equals the area enclosed inside the closed P-V indicator loop.',
        ],
        equations: ['eta_max = 1 - T_C / T_H', 'W_net = integral P dV'],
      },
    ],
  },
  'johnson-ee-fundamentals': {
    accent: '#ea580c', accentDark: '#7c2d12', accentLight: '#ffedd5',
    chapterTitle: 'AC Steady-State & Series RLC Resonance',
    chapterSummary: 'Complex phasor impedance, Kirchhoff voltage law, resonant frequency omega_0, and circuit quality factor Q.',
    topics: ['Series RLC Circuit', 'Impedance Phasors', 'Resonance Frequency', 'Kirchhoff Laws'],
    pages: [
      {
        n: 1, printed: '124',
        title: 'Series RLC Circuit & Phasor Resonance',
        summary: 'Analyzes sinusoidal AC excitation of R, L, and C in series, showing inductive and capacitive reactance cancellation at resonance.',
        concepts: ['Impedance', 'RLC Resonance', 'Inductive Reactance', 'Phase Angle'],
        figure: {
          kind: 'circuit',
          label: 'Fig. 4.14',
          caption: 'Series RLC AC circuit schematic with voltage drop phasor balance V_S = V_R + V_L + V_C.',
          shows: 'Closed AC loop containing sinusoidal voltage source Vs, resistor R, inductor L, and capacitor C with total impedance expression.',
          concepts: ['Series RLC', 'Impedance Z', 'Resonance'],
          simIdea: 'Sweep AC frequency omega, resistance R, L, and C to track current magnitude |I| and phase angle phi around resonance.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#7c2d12" font-family="Arial" font-size="22" font-weight="bold">Series RLC Sinusoidal Steady-State Circuit</text>
            <circle cx="150" cy="270" r="42" fill="#ffedd5" stroke="#ea580c" stroke-width="3"/>
            <path d="M130 270 Q140 250 150 270 Q160 290 170 270" fill="none" stroke="#ea580c" stroke-width="3"/>
            <text x="90" y="275" text-anchor="end" font-family="Arial" font-size="18" font-weight="bold">V_s(t)</text>
            <line x1="150" y1="228" x2="150" y2="145" stroke="#1e293b" stroke-width="4"/>
            <line x1="150" y1="145" x2="260" y2="145" stroke="#1e293b" stroke-width="4"/>
            <polyline points="260,145 270,125 288,165 306,125 324,165 342,125 352,145" fill="none" stroke="#1d4ed8" stroke-width="4"/>
            <text x="306" y="112" text-anchor="middle" fill="#1d4ed8" font-family="Arial" font-size="18" font-weight="bold">R</text>
            <line x1="352" y1="145" x2="430" y2="145" stroke="#1e293b" stroke-width="4"/>
            <path d="M430,145 Q445,115 460,145 Q475,115 490,145 Q505,115 520,145" fill="none" stroke="#0f766e" stroke-width="4"/>
            <text x="475" y="112" text-anchor="middle" fill="#0f766e" font-family="Arial" font-size="18" font-weight="bold">L (j w L)</text>
            <line x1="520" y1="145" x2="680" y2="145" stroke="#1e293b" stroke-width="4"/>
            <line x1="680" y1="145" x2="680" y2="250" stroke="#1e293b" stroke-width="4"/>
            <line x1="650" y1="250" x2="710" y2="250" stroke="#9333ea" stroke-width="5"/>
            <line x1="650" y1="280" x2="710" y2="280" stroke="#9333ea" stroke-width="5"/>
            <text x="725" y="272" fill="#9333ea" font-family="Arial" font-size="18" font-weight="bold">C (-j / wC)</text>
            <line x1="680" y1="280" x2="680" y2="395" stroke="#1e293b" stroke-width="4"/>
            <line x1="680" y1="395" x2="150" y2="395" stroke="#1e293b" stroke-width="4"/>
            <line x1="150" y1="395" x2="150" y2="312" stroke="#1e293b" stroke-width="4"/>
            <text x="420" y="460" text-anchor="middle" fill="#334155" font-family="monospace" font-size="18">Z(j w) = R + j (w L - 1 / (w C))</text>
            <text x="420" y="500" text-anchor="middle" fill="#ea580c" font-family="monospace" font-size="18">Resonance frequency: w_0 = 1 / sqrt(L C)  =&gt;  |Z| = R (Minimum)</text>
          `,
        },
        bodyParagraphs: [
          'Transforming time-domain differential equations into the frequency phasor domain replaces derivatives with j*omega*L and integrals with 1/(j*omega*C).',
          'At resonant frequency omega_0 = 1 / sqrt(L*C), inductive and capacitive reactances cancel identically so circuit impedance is purely resistive (Z = R) and current amplitude peaks.',
        ],
        equations: ['Z = R + j(wL - 1/(wC))', 'f_0 = 1 / (2 pi sqrt(LC))', 'Q = (1/R) sqrt(L/C)'],
      },
    ],
  },
  'ellingson-electromagnetics': {
    accent: '#0d9488', accentDark: '#134e4a', accentLight: '#ccfbf1',
    chapterTitle: 'Transmission Lines & Standing Wave Reflection',
    chapterSummary: 'Distributed-element telegrapher equations, characteristic impedance Z_0, and Smith-chart reflection coefficient Gamma.',
    topics: ['Transmission Lines', 'Reflection Coefficient', 'VSWR', 'Impedance Matching'],
    pages: [
      {
        n: 1, printed: '82',
        title: 'Transmission Line Terminated in Load Impedance Z_L',
        summary: 'Relates incident and reflected voltage waves via the reflection coefficient Gamma = (Z_L - Z_0)/(Z_L + Z_0).',
        concepts: ['Reflection Coefficient', 'Standing Wave Ratio', 'Characteristic Impedance', 'Wave Propagation'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 3.11',
          caption: 'Two-conductor RF transmission line of characteristic impedance Z0 feeding load impedance ZL.',
          shows: 'Transmission line of length l with forward wave V+ and reflected wave V- standing along z toward load ZL.',
          concepts: ['Transmission Line', 'VSWR', 'Impedance Mismatch'],
          simIdea: 'Adjust load resistance Z_L relative to line Z_0 to visualize reflected wave amplitude and VSWR envelope.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#134e4a" font-family="Arial" font-size="22" font-weight="bold">Lossless Transmission Line Reflection &amp; Standing Waves</text>
            <line x1="140" y1="200" x2="620" y2="200" stroke="#1e293b" stroke-width="5"/>
            <line x1="140" y1="300" x2="620" y2="300" stroke="#1e293b" stroke-width="5"/>
            <rect x="620" y="210" width="60" height="80" fill="#ccfbf1" stroke="#0d9488" stroke-width="3"/>
            <text x="650" y="258" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold">Z_L</text>
            <line x1="620" y1="200" x2="650" y2="200" stroke="#1e293b" stroke-width="3"/><line x1="650" y1="200" x2="650" y2="210" stroke="#1e293b" stroke-width="3"/>
            <line x1="620" y1="300" x2="650" y2="300" stroke="#1e293b" stroke-width="3"/><line x1="650" y1="290" x2="650" y2="300" stroke="#1e293b" stroke-width="3"/>
            <path d="M180,250 Q240,210 300,250 Q360,290 420,250 Q480,210 540,250 Q580,275 610,250" fill="none" stroke="#1d4ed8" stroke-width="3"/>
            <text x="380" y="180" text-anchor="middle" fill="#1d4ed8" font-family="Arial" font-size="16" font-weight="bold">Z_0, phase velocity v_p  ---&gt;  V^+</text>
            <text x="380" y="340" text-anchor="middle" fill="#dc2626" font-family="Arial" font-size="16" font-weight="bold">&lt;---  Reflected V^- = Gamma * V^+</text>
            <text x="420" y="435" text-anchor="middle" fill="#334155" font-family="monospace" font-size="18">Gamma = (Z_L - Z_0) / (Z_L + Z_0)</text>
            <text x="420" y="475" text-anchor="middle" fill="#0f766e" font-family="monospace" font-size="18">VSWR = (1 + |Gamma|) / (1 - |Gamma|)  [Matched load: Gamma=0, VSWR=1]</text>
          `,
        },
        bodyParagraphs: [
          'When signal wavelength is comparable to interconnect length, lumped circuit assumptions fail and conductors behave as distributed transmission lines characterized by Z_0 = sqrt(L/C).',
          'Any discontinuity Z_L != Z_0 triggers a backward-traveling reflection proportional to Gamma, forming spatial standing-wave maxima and minima along the guide.',
        ],
        equations: ['Gamma = (Z_L - Z_0) / (Z_L + Z_0)', 'VSWR = (1 + |Gamma|) / (1 - |Gamma|)'],
      },
    ],
  },
  'baraniuk-signals-systems': {
    accent: '#4f46e5', accentDark: '#312e81', accentLight: '#e0e7ff',
    chapterTitle: 'Fourier Analysis & Nyquist Sampling Theorem',
    chapterSummary: 'Continuous-to-discrete sampling in time and spectral periodic replication without aliasing.',
    topics: ['Fourier Transform', 'Nyquist Sampling Rate', 'Aliasing', 'Bandlimited Signals'],
    pages: [
      {
        n: 1, printed: '156',
        title: 'Nyquist-Shannon Sampling & Frequency-Domain Aliasing',
        summary: 'Demonstrates how sampling a signal bandlimited to B Hz at rate f_s >= 2B prevents adjacent spectral replicas from overlapping.',
        concepts: ['Nyquist Rate', 'Fourier Spectrum', 'Aliasing', 'Ideal Reconstruction Filter'],
        figure: {
          kind: 'graph',
          label: 'Fig. 8.4',
          caption: 'Sampled signal spectrum X_s(f) with non-overlapping replicas when f_s > 2 f_max.',
          shows: 'Frequency spectrum showing baseband triangle [-f_m, f_m] replicated every f_s Hz alongside ideal low-pass brick-wall filter.',
          concepts: ['Sampling Theorem', 'Frequency Spectrum', 'Aliasing'],
          simIdea: 'Slide sampling frequency f_s below and above Nyquist rate 2B to watch spectral replicas collide into aliasing.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#312e81" font-family="Arial" font-size="22" font-weight="bold">Frequency-Domain Spectrum Under Uniform Sampling</text>
            <line x1="80" y1="320" x2="760" y2="320" stroke="#334155" stroke-width="3"/>
            <line x1="420" y1="130" x2="420" y2="320" stroke="#334155" stroke-width="2"/>
            <polygon points="340,320 420,175 500,320" fill="#c7d2fe" stroke="#4f46e5" stroke-width="3"/>
            <polygon points="130,320 210,175 290,320" fill="#e2e8f0" stroke="#64748b" stroke-width="2" stroke-dasharray="5 3"/>
            <polygon points="550,320 630,175 710,320" fill="#e2e8f0" stroke="#64748b" stroke-width="2" stroke-dasharray="5 3"/>
            <rect x="315" y="155" width="210" height="165" fill="none" stroke="#16a34a" stroke-width="3" stroke-dasharray="8 4"/>
            <text x="420" y="145" text-anchor="middle" fill="#15803d" font-family="Arial" font-size="15" font-weight="bold">LPF Reconstruction Window</text>
            <text x="210" y="352" text-anchor="middle" font-family="monospace" font-size="16">-f_s</text>
            <text x="340" y="352" text-anchor="middle" font-family="monospace" font-size="16">-B</text>
            <text x="420" y="352" text-anchor="middle" font-family="monospace" font-size="16">0</text>
            <text x="500" y="352" text-anchor="middle" font-family="monospace" font-size="16">+B</text>
            <text x="630" y="352" text-anchor="middle" font-family="monospace" font-size="16">+f_s</text>
            <text x="420" y="435" text-anchor="middle" fill="#334155" font-family="monospace" font-size="18">Exact Recovery Condition: f_s &gt; 2 B (Nyquist Frequency)</text>
            <text x="420" y="475" text-anchor="middle" fill="#dc2626" font-family="Arial" font-size="16">When f_s &lt; 2B, high-frequency tails fold into baseband as irreversible aliasing.</text>
          `,
        },
        bodyParagraphs: [
          'Multiplying a continuous-time signal x(t) by an impulse train spaced by T_s = 1/f_s convolves X(f) in frequency with impulses every f_s Hz.',
          'Provided the signal contains no energy above bandwidth B and f_s > 2B, an ideal low-pass filter recovers x(t) identically via sinc interpolation.',
        ],
        equations: ['f_Nyquist = 2 f_max = 2 B', 'X_s(f) = (1 / T_s) sum X(f - k f_s)'],
      },
    ],
  },
  'baker-statics-solids': {
    accent: '#0f766e', accentDark: '#134e4a', accentLight: '#d1fae5',
    chapterTitle: 'Truss Structural Analysis & Method of Joints',
    chapterSummary: 'Two-force truss members, support pin/roller reactions, and tension vs compression member forces.',
    topics: ['Method of Joints', 'Warren Truss', 'Tension & Compression', 'Support Reactions'],
    pages: [
      {
        n: 1, printed: '104',
        title: 'Simply Supported Warren Truss & Axial Member Forces',
        summary: 'Determines external support reactions R_A, R_B and resolves axial tension/compression in each diagonal and chord bar.',
        concepts: ['Truss Analysis', 'Method of Joints', 'Tension', 'Compression'],
        figure: {
          kind: 'geometry',
          label: 'Fig. 5.6',
          caption: 'Triangular Warren bridge truss carrying vertical midspan load P with pin and roller supports.',
          shows: 'Equilateral truss frame ABCD with pin reaction at A, roller reaction at C, top compression member BD, and applied vertical load P at bottom joint D.',
          concepts: ['Bridge Truss', 'Axial Force', 'Equilibrium'],
          simIdea: 'Vary external load P and span geometry angle to compute tension vs compression forces in every bar.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#134e4a" font-family="Arial" font-size="22" font-weight="bold">Determinate Planar Truss Under Concentrated Load</text>
            <line x1="140" y1="340" x2="700" y2="340" stroke="#1d4ed8" stroke-width="6"/>
            <line x1="280" y1="160" x2="560" y2="160" stroke="#dc2626" stroke-width="6"/>
            <line x1="140" y1="340" x2="280" y2="160" stroke="#dc2626" stroke-width="5"/>
            <line x1="280" y1="160" x2="420" y2="340" stroke="#1d4ed8" stroke-width="5"/>
            <line x1="420" y1="340" x2="560" y2="160" stroke="#1d4ed8" stroke-width="5"/>
            <line x1="560" y1="160" x2="700" y2="340" stroke="#dc2626" stroke-width="5"/>
            <circle cx="140" cy="340" r="8" fill="#0f172a"/><text x="120" y="330" font-weight="bold" font-size="16">A (Pin)</text>
            <circle cx="420" cy="340" r="8" fill="#0f172a"/><text x="435" y="365" font-weight="bold" font-size="16">Joint D</text>
            <circle cx="700" cy="340" r="8" fill="#0f172a"/><text x="690" y="330" font-weight="bold" font-size="16">C (Roller)</text>
            <defs><marker id="arrCE" markerWidth="11" markerHeight="11" refX="9" refY="5.5" orient="auto"><path d="M0,1 L10,5.5 L0,10 Z" fill="#b45309"/></marker></defs>
            <line x1="420" y1="348" x2="420" y2="435" stroke="#b45309" stroke-width="5" marker-end="url(#arrCE)"/>
            <text x="435" y="420" fill="#b45309" font-family="Arial" font-size="19" font-weight="bold">Load P = 20 kN</text>
            <text x="140" y="405" text-anchor="middle" fill="#15803d" font-family="Arial" font-size="16" font-weight="bold">R_Ay = P/2 = 10 kN</text>
            <text x="700" y="405" text-anchor="middle" fill="#15803d" font-family="Arial" font-size="16" font-weight="bold">R_Cy = P/2 = 10 kN</text>
            <text x="420" y="495" text-anchor="middle" fill="#334155" font-family="Arial" font-size="16">Red: Compression Members | Blue: Tension Members | m + r = 2j (Determinate)</text>
          `,
        },
        bodyParagraphs: [
          'Pin-jointed truss members loaded exclusively at joints act as two-force members carrying pure axial tension or compression.',
          'Global moment equilibrium gives vertical reactions at supports A and C, after which joint-by-joint Sum(Fx)=0 and Sum(Fy)=0 solve each member force.',
        ],
        equations: ['m + r = 2j (Static Determinacy)', 'F_AC = (P / 2) / sin(60°)'],
      },
    ],
  },
  'woolf-process-control': {
    accent: '#059669', accentDark: '#064e3b', accentLight: '#d1fae5',
    chapterTitle: 'Feedback Control Loops & PID Tuning',
    chapterSummary: 'Closed-loop transfer functions, Proportional-Integral-Derivative action, overshoot, and settling time.',
    topics: ['PID Controller', 'Closed-Loop Transfer Function', 'Step Response', 'Steady-State Error'],
    pages: [
      {
        n: 1, printed: '45',
        title: 'PID Feedback Control Loop & Step Response',
        summary: 'Shows how P, I, and D control gains shape a chemical reactor temperature step response toward zero steady-state offset.',
        concepts: ['PID Control', 'Feedback Loop', 'Overshoot', 'Zero Offset'],
        figure: {
          kind: 'diagram',
          label: 'Fig. 3.1',
          caption: 'Negative-feedback PID loop regulating reactor process variable y(t) against setpoint r(t).',
          shows: 'Summing junction computing e(t)=r(t)-y(t) into PID controller u(t) driving plant G(s) with sensor feedback.',
          concepts: ['PID Loop', 'Setpoint', 'Transfer Function'],
          simIdea: 'Tune K_p, K_i, and K_d sliders to inspect rise time, percent overshoot, and steady-state error.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#064e3b" font-family="Arial" font-size="22" font-weight="bold">Closed-Loop PID Process Control Architecture</text>
            <defs><marker id="arrChE" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,1 L9,5 L0,9 Z" fill="#059669"/></marker></defs>
            <text x="80" y="210" font-family="Arial" font-size="18" font-weight="bold">r(t) Setpoint</text>
            <line x1="95" y1="225" x2="180" y2="225" stroke="#059669" stroke-width="3" marker-end="url(#arrChE)"/>
            <circle cx="205" cy="225" r="22" fill="#d1fae5" stroke="#059669" stroke-width="3"/>
            <text x="205" y="232" text-anchor="middle" font-size="20" font-weight="bold">Σ</text>
            <text x="235" y="212" font-family="monospace" font-size="15">e(t)</text>
            <line x1="227" y1="225" x2="292" y2="225" stroke="#059669" stroke-width="3" marker-end="url(#arrChE)"/>
            <rect x="300" y="180" width="155" height="90" rx="10" fill="#dbeafe" stroke="#1d4ed8" stroke-width="3"/>
            <text x="377" y="220" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold">PID G_c(s)</text>
            <text x="377" y="246" text-anchor="middle" font-family="monospace" font-size="13">Kp + Ki/s + Kd s</text>
            <line x1="455" y1="225" x2="512" y2="225" stroke="#059669" stroke-width="3" marker-end="url(#arrChE)"/>
            <rect x="520" y="180" width="155" height="90" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="3"/>
            <text x="597" y="220" text-anchor="middle" font-family="Arial" font-size="18" font-weight="bold">Plant G_p(s)</text>
            <text x="597" y="246" text-anchor="middle" font-family="Arial" font-size="14">CSTR Reactor</text>
            <line x1="675" y1="225" x2="755" y2="225" stroke="#059669" stroke-width="3" marker-end="url(#arrChE)"/>
            <text x="720" y="210" font-family="Arial" font-size="18" font-weight="bold">y(t)</text>
            <path d="M715 225 L715 355 L205 355 L205 253" fill="none" stroke="#334155" stroke-width="3" marker-end="url(#arrChE)"/>
            <rect x="420" y="330" width="140" height="48" rx="8" fill="#f1f5f9" stroke="#475569" stroke-width="2"/>
            <text x="490" y="360" text-anchor="middle" font-family="Arial" font-size="15">Sensor H(s)</text>
            <text x="420" y="455" text-anchor="middle" fill="#334155" font-family="monospace" font-size="17">u(t) = Kp e(t) + Ki integral(e dt) + Kd de/dt</text>
            <text x="420" y="492" text-anchor="middle" fill="#064e3b" font-family="Arial" font-size="15">Integral action eliminates steady-state offset; Derivative action dampens oscillation.</text>
          `,
        },
        bodyParagraphs: [
          'Continuous chemical reactors experience feed concentration and jacket cooling disturbances that push product composition away from desired setpoints.',
          'Proportional-Integral-Derivative controllers combine present error, accumulated past error, and rate of change prediction into a unified valve command.',
        ],
        equations: ['Y(s)/R(s) = (Gc Gp) / (1 + Gc Gp H)', 'u(t) = Kp e(t) + Ki int(e) dt + Kd de/dt'],
      },
    ],
  },
  'openstax-physics': {
    accent: '#0284c7', accentDark: '#0c4a6e', accentLight: '#e0f2fe',
    chapterTitle: 'Electromagnetic Induction & Lenz Law',
    chapterSummary: 'Magnetic flux linkage, Faraday law of induction, opposing induced EMF, and generator operation.',
    topics: ['Faraday Law', 'Magnetic Flux', 'Induced EMF', 'Lenz Law'],
    pages: [
      {
        n: 1, printed: '310',
        title: 'Faraday Law of Electromagnetic Induction',
        summary: 'Demonstrates how time-varying magnetic flux linkage induces an opposing electromotive force proportional to N dPhi_B/dt.',
        concepts: ['Faraday Law', 'Magnetic Flux', 'Lenz Law', 'Induced Current'],
        figure: {
          kind: 'apparatus',
          label: 'Fig. 20.4',
          caption: 'Moving bar magnet alternating magnetic flux through an N-turn solenoid coil.',
          shows: 'Bar magnet moving axially into a helical copper coil wired to a galvanometer measuring induced current deflection.',
          concepts: ['Magnetic Flux', 'Induced EMF', 'Solenoid'],
          simIdea: 'Vary magnet velocity v and coil turns N to see induced voltage EMF = -N dPhi/dt flip polarity.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#0c4a6e" font-family="Arial" font-size="22" font-weight="bold">Faraday Induction: Moving Magnet &amp; Solenoid</text>
            <rect x="115" y="215" width="95" height="60" fill="#dc2626" stroke="#7f1d1d" stroke-width="3"/><text x="162" y="252" text-anchor="middle" fill="#fff" font-size="20" font-weight="bold">S</text>
            <rect x="210" y="215" width="95" height="60" fill="#2563eb" stroke="#1e3a8a" stroke-width="3"/><text x="257" y="252" text-anchor="middle" fill="#fff" font-size="20" font-weight="bold">N</text>
            <line x1="257" y1="185" x2="345" y2="185" stroke="#0f766e" stroke-width="4"/>
            <text x="300" y="172" text-anchor="middle" fill="#0f766e" font-size="16" font-weight="bold">Velocity v --&gt;</text>
            <rect x="410" y="185" width="210" height="120" rx="14" fill="none" stroke="#b45309" stroke-width="6"/>
            <line x1="450" y1="185" x2="450" y2="305" stroke="#b45309" stroke-width="5"/>
            <line x1="490" y1="185" x2="490" y2="305" stroke="#b45309" stroke-width="5"/>
            <line x1="530" y1="185" x2="530" y2="305" stroke="#b45309" stroke-width="5"/>
            <line x1="570" y1="185" x2="570" y2="305" stroke="#b45309" stroke-width="5"/>
            <circle cx="515" cy="395" r="42" fill="#e0f2fe" stroke="#0284c7" stroke-width="3"/>
            <line x1="515" y1="395" x2="542" y2="372" stroke="#dc2626" stroke-width="4"/>
            <text x="515" y="422" text-anchor="middle" font-size="16" font-weight="bold">V</text>
            <line x1="450" y1="305" x2="475" y2="395" stroke="#334155" stroke-width="3"/>
            <line x1="570" y1="305" x2="555" y2="395" stroke="#334155" stroke-width="3"/>
            <text x="420" y="495" text-anchor="middle" fill="#334155" font-family="monospace" font-size="18">emf = -N * d(B A cos(theta)) / dt  [Volts]</text>
          `,
        },
        bodyParagraphs: [
          'Changing the magnetic flux enclosed by a conductive loop induces an electric field whose closed-loop integral equals the electromotive force.',
          'By Lenz law, the induced current generates a secondary magnetic field opposing the change in external flux.',
        ],
        equations: ['Phi_B = integral B . dA', 'emf = -N dPhi_B / dt'],
      },
    ],
  },
  'openstax-statistics': {
    accent: '#4338ca', accentDark: '#1e1b4b', accentLight: '#e0e7ff',
    chapterTitle: 'Probability Distributions & Process Capability',
    chapterSummary: 'Gaussian probability density, standard deviation sigma bounds, and sampling error estimation.',
    topics: ['Normal Distribution', 'Standard Deviation', 'Central Limit Theorem', 'Confidence Interval'],
    pages: [
      {
        n: 1, printed: '180',
        title: 'Normal Distribution & Six-Sigma Empirical Rule',
        summary: 'Plots symmetric Gaussian density around mean mu showing 68%, 95%, and 99.7% engineering tolerance coverage.',
        concepts: ['Gaussian Density', 'Standard Deviation', 'Mean', 'Process Tolerance'],
        figure: {
          kind: 'graph',
          label: 'Fig. 6.2',
          caption: 'Standard normal curve N(mu, sigma^2) illustrating 1-sigma, 2-sigma, and 3-sigma intervals.',
          shows: 'Bell-shaped Gaussian probability density curve centered at mu with shaded +/-1 sigma (68.3%) and +/-2 sigma (95.4%) bands.',
          concepts: ['Normal Curve', 'Variance', 'Z-Score'],
          simIdea: 'Vary population mean mu and spread sigma to inspect tail probability outside engineering tolerance limits.',
          svg: `
            <rect x="40" y="30" width="760" height="528" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
            <text x="420" y="75" text-anchor="middle" fill="#1e1b4b" font-family="Arial" font-size="22" font-weight="bold">Gaussian Distribution &amp; 68-95-99.7 Rule</text>
            <line x1="90" y1="380" x2="750" y2="380" stroke="#334155" stroke-width="3"/>
            <path d="M120,378 C240,376 290,140 420,140 C550,140 600,376 720,378" fill="#e0e7ff" stroke="#4338ca" stroke-width="4"/>
            <line x1="420" y1="140" x2="420" y2="380" stroke="#1e1b4b" stroke-width="2" stroke-dasharray="6 4"/>
            <line x1="335" y1="215" x2="335" y2="380" stroke="#4338ca" stroke-width="2" stroke-dasharray="5 3"/>
            <line x1="505" y1="215" x2="505" y2="380" stroke="#4338ca" stroke-width="2" stroke-dasharray="5 3"/>
            <text x="420" y="295" text-anchor="middle" fill="#1e1b4b" font-size="18" font-weight="bold">68.3%</text>
            <text x="420" y="408" text-anchor="middle" font-family="monospace" font-size="16">mu</text>
            <text x="335" y="408" text-anchor="middle" font-family="monospace" font-size="16">-1σ</text>
            <text x="505" y="408" text-anchor="middle" font-family="monospace" font-size="16">+1σ</text>
            <text x="250" y="408" text-anchor="middle" font-family="monospace" font-size="16">-2σ</text>
            <text x="590" y="408" text-anchor="middle" font-family="monospace" font-size="16">+2σ</text>
            <text x="420" y="475" text-anchor="middle" fill="#334155" font-family="monospace" font-size="17">f(x) = (1 / (sigma sqrt(2 pi))) exp(-0.5 ((x - mu)/sigma)^2)</text>
          `,
        },
        bodyParagraphs: [
          'Measurement noise, resistor manufacturing tolerances, and thermal fluctuations cluster around expected means according to the Central Limit Theorem.',
          'Standardizing observations via Z = (x - mu) / sigma maps any Gaussian distribution onto tabular cumulative probabilities.',
        ],
        equations: ['Z = (x - mu) / sigma', 'SE = sigma / sqrt(n)'],
      },
    ],
  },
};

function renderPageSvg(manifest: any, spec: SeedBookSpec, p: SeedPageSpec): string {
  const deptLabel = manifest.department ? String(manifest.department).toUpperCase() : 'CORE';
  const body = p.bodyParagraphs.map((para, idx) => {
    const words = para.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > 86) { lines.push(cur); cur = w; }
      else cur = (cur ? cur + ' ' : '') + w;
    }
    if (cur) lines.push(cur);
    const baseY = 985 + idx * 96;
    return lines.slice(0, 4).map((l, j) => `<text x="80" y="${baseY + j * 24}" fill="#1e293b" font-family="Georgia,serif" font-size="19">${esc(l)}</text>`).join('');
  }).join('');
  const eqs = (p.equations ?? []).slice(0, 3).map((e, i) =>
    `<rect x="80" y="${1270 + i * 34}" width="840" height="28" rx="4" fill="#f1f5f9"/><text x="100" y="${1290 + i * 34}" fill="${spec.accentDark}" font-family="monospace" font-size="16" font-weight="bold">${esc(e)}</text>`
  ).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <rect width="${W}" height="${H}" fill="#ffffff"/>
    <rect x="0" y="0" width="${W}" height="14" fill="${spec.accent}"/>
    <text x="80" y="64" fill="#64748b" font-family="Arial,sans-serif" font-size="16" font-weight="bold">${esc(manifest.title.toUpperCase())}  |  ${esc(deptLabel)}  |  ${esc(manifest.licence)}</text>
    <text x="920" y="64" text-anchor="end" fill="#475569" font-family="Arial,sans-serif" font-size="16" font-weight="bold">Page ${esc(p.printed)}</text>
    <line x1="80" y1="82" x2="920" y2="82" stroke="#cbd5e1" stroke-width="2"/>
    <text x="80" y="138" fill="${spec.accentDark}" font-family="Arial,sans-serif" font-size="17" font-weight="bold">CHAPTER 1: ${esc(spec.chapterTitle)}</text>
    <text x="80" y="188" fill="#0f172a" font-family="Georgia,serif" font-size="30" font-weight="bold">${esc(p.title)}</text>
    <text x="80" y="232" fill="#475569" font-family="Georgia,serif" font-size="17">${esc(p.summary.slice(0, 96))}</text>
    <g transform="translate(80, 350)">${p.figure.svg}</g>
    <text x="80" y="950" fill="${spec.accent}" font-family="Arial,sans-serif" font-size="16" font-weight="bold">${esc(p.figure.label)}: ${esc(p.figure.caption.slice(0, 96))}</text>
    ${body}
    ${eqs}
    <text x="500" y="1382" text-anchor="middle" fill="#64748b" font-family="Arial,sans-serif" font-size="13">${esc(manifest.credit)}</text>
  </svg>`;
}

function renderCoverSvg(manifest: any, spec: SeedBookSpec): string {
  const dept = (manifest.department || manifest.collection || 'ENG').toUpperCase();
  const titleWords = String(manifest.title).split(' ');
  const t1 = titleWords.slice(0, 3).join(' ');
  const t2 = titleWords.slice(3).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1140" viewBox="0 0 800 1140">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${spec.accentDark}"/><stop offset="100%" stop-color="${spec.accent}"/></linearGradient></defs>
    <rect width="800" height="1140" fill="url(#g)"/>
    <rect x="48" y="48" width="704" height="1044" rx="18" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="3"/>
    <rect x="84" y="96" width="180" height="44" rx="22" fill="rgba(255,255,255,0.18)"/>
    <text x="174" y="125" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="20" font-weight="bold">${esc(dept)} TEXTBOOK</text>
    <text x="84" y="290" fill="#ffffff" font-family="Georgia,serif" font-size="52" font-weight="bold">${esc(t1)}</text>
    ${t2 ? `<text x="84" y="362" fill="${spec.accentLight}" font-family="Georgia,serif" font-size="44" font-weight="bold">${esc(t2)}</text>` : ''}
    <text x="84" y="450" fill="rgba(255,255,255,0.88)" font-family="Arial,sans-serif" font-size="24">${esc((manifest.authors ?? [manifest.publisher]).join(', '))}</text>
    <rect x="84" y="880" width="632" height="140" rx="12" fill="rgba(0,0,0,0.25)"/>
    <text x="114" y="932" fill="#ffffff" font-family="Arial,sans-serif" font-size="22" font-weight="bold">${esc(manifest.subjectLabel)} · ${esc(manifest.level || 'Undergraduate')}</text>
    <text x="114" y="975" fill="rgba(255,255,255,0.82)" font-family="Arial,sans-serif" font-size="18">Open Textbook · ${esc(manifest.licence)}</text>
  </svg>`;
}

function deterministicVec(text: string, dims = EMBED_DIMS): Float32Array {
  const v = new Float32Array(dims);
  const tokens = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) h = Math.imul(h ^ tok.charCodeAt(i), 16777619);
    for (let k = 0; k < 4; k++) {
      const idx = Math.abs(h + k * 7919) % dims;
      v[idx] = (v[idx] ?? 0) + ((h & 1) ? 1 : -1);
    }
  }
  return normalize(v);
}

async function main() {
  const openDir = path.resolve(process.cwd(), 'src/library/open');
  const manifests = fs.readdirSync(openDir).filter((f) => f.endsWith('.json')).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(openDir, f), 'utf8')));

  const allBooks: LibBook[] = [];
  const byCollection = new Map<string, LibBook[]>();
  const allChapters: LibChapter[] = [];
  const allText = new Map<string, string>();
  const now = new Date().toISOString();

  for (const m of manifests) {
    const spec = BOOK_SEEDS[m.id];
    const bookId = m.id as string;
    const dept: LibDepartment | undefined = m.department;
    const depts: LibDepartment[] | undefined = m.departments;
    const collection = String(m.collection || dept || 'open-textbooks');

    let ready = false;
    const chaptersMeta: LibBook['chapters'] = [];
    let pageCount = 0;
    let coverUrl: string | undefined;
    let coverThumbUrl: string | undefined;
    let coverColors: LibBook['coverColors'] | undefined;

    if (spec) {
      ready = true;
      pageCount = spec.pages.length;
      const covPng = await sharp(Buffer.from(renderCoverSvg(m, spec))).jpeg({ quality: 90 }).toBuffer();
      const covThumb = await sharp(covPng).resize(320).webp({ quality: 84 }).toBuffer();
      await libFiles.write(`books/${bookId}/cover.jpg`, covPng, 'image/jpeg');
      await libFiles.write(`books/${bookId}/cover.t.webp`, covThumb, 'image/webp');
      coverUrl = `/api/lib/files/books/${bookId}/cover.jpg`;
      coverThumbUrl = `/api/lib/files/books/${bookId}/cover.t.webp`;
      coverColors = { main: spec.accent, dark: spec.accentDark, light: spec.accentLight };

      const chPages: LibPage[] = [];
      for (const p of spec.pages) {
        const pid = pageIdOf(bookId, 1, p.n);
        const pageImg = await sharp(Buffer.from(renderPageSvg(m, spec, p))).jpeg({ quality: 92 }).toBuffer();
        const pageThumb = await sharp(pageImg).resize(320).webp({ quality: 84 }).toBuffer();
        await libFiles.write(pageFile(bookId, 1, p.n, '.jpg'), pageImg, 'image/jpeg');
        await libFiles.write(pageFile(bookId, 1, p.n, '.t.webp'), pageThumb, 'image/webp');

        const plainText = [p.title, p.summary, ...p.bodyParagraphs, ...(p.equations ?? []), `${p.figure.label}: ${p.figure.caption}`].join('\n\n');
        await libFiles.write(pageFile(bookId, 1, p.n, '.txt'), plainText, 'text/plain; charset=utf-8');
        allText.set(pid, plainText);

        // Crop figure matching normalized FIG_BOX exactly
        const fx = Math.round(FIG_BOX.x * W), fy = Math.round(FIG_BOX.y * H);
        const fw = Math.round(FIG_BOX.w * W), fh = Math.round(FIG_BOX.h * H);
        const figImg = await sharp(pageImg).extract({ left: fx, top: fy, width: fw, height: fh }).jpeg({ quality: 92 }).toBuffer();
        const figThumb = await sharp(figImg).resize(320).webp({ quality: 84 }).toBuffer();
        await libFiles.write(`books/${bookId}/ch01/p${String(p.n).padStart(3, '0')}-f1.jpg`, figImg, 'image/jpeg');
        await libFiles.write(`books/${bookId}/ch01/p${String(p.n).padStart(3, '0')}-f1.t.webp`, figThumb, 'image/webp');

        const fig: LibFigure = {
          id: `${pid}-f1`, pageId: pid, bookId, chapter: 1,
          label: p.figure.label, caption: p.figure.caption, kind: p.figure.kind,
          shows: p.figure.shows, concepts: p.figure.concepts, box: FIG_BOX,
          imageUrl: `/api/lib/files/books/${bookId}/ch01/p${String(p.n).padStart(3, '0')}-f1.jpg`,
          thumbUrl: `/api/lib/files/books/${bookId}/ch01/p${String(p.n).padStart(3, '0')}-f1.t.webp`,
          w: fw, h: fh, simScore: 3, simIdea: p.figure.simIdea,
        };
        chPages.push({
          id: pid, bookId, chapter: 1, n: p.n, printed: p.printed, kind: 'content',
          title: p.title, summary: p.summary, concepts: p.concepts,
          imageUrl: `/api/lib/files/${pageFile(bookId, 1, p.n, '.jpg')}`,
          thumbUrl: `/api/lib/files/${pageFile(bookId, 1, p.n, '.t.webp')}`,
          w: W, h: H, figures: [fig],
        });
      }

      const ch: LibChapter = {
        bookId, n: 1, title: spec.chapterTitle, summary: spec.chapterSummary,
        topics: spec.topics, pageCount: chPages.length, pages: chPages, pdfUrl: m.pdf?.url,
      };
      chapterSchema.parse(ch);
      await libFiles.write(chapterFile(bookId, 1), JSON.stringify(ch, null, 2), 'application/json');
      allChapters.push(ch);
      chaptersMeta.push({ n: 1, title: spec.chapterTitle, pageCount: chPages.length, summary: spec.chapterSummary, topics: spec.topics });
    } else {
      chaptersMeta.push({ n: 1, title: `${m.subjectLabel} Foundations`, pageCount: 0 });
    }

    const book: LibBook = {
      id: bookId, source: 'open', title: m.title, ...(m.spineTitle ? { spineTitle: m.spineTitle } : {}),
      authors: m.authors ?? [], publisher: m.publisher, classLevel: 0,
      subject: m.subject as LibSubject, subjectLabel: m.subjectLabel, language: m.language ?? 'en',
      chapters: chaptersMeta, pageCount, ready,
      ...(coverUrl ? { coverUrl } : {}), ...(coverThumbUrl ? { coverThumbUrl } : {}), ...(coverColors ? { coverColors } : {}),
      sourceUrl: m.sourceUrl, credit: m.credit, collection, licence: m.licence, licenceUrl: m.licenceUrl,
      ...(dept ? { department: dept } : {}), ...(depts?.length ? { departments: depts } : {}),
      level: m.level || 'Undergraduate',
    };
    bookSchema.parse(book);
    await libFiles.write(bookFile(bookId), JSON.stringify(book, null, 2), 'application/json');
    allBooks.push(book);
    const list = byCollection.get(collection) ?? [];
    list.push(book);
    byCollection.set(collection, list);
  }

  // Write per-collection catalog files (read automatically by Library.catalog())
  for (const col of COLLECTIONS) {
    const books = byCollection.get(col.id) ?? [];
    const cat: LibCatalog = { version: 'eng-1', updatedAt: now, books };
    catalogSchema.parse(cat);
    await libFiles.write(collectionCatalogFile(col.id), JSON.stringify(cat, null, 2), 'application/json');
  }
  // Empty root school catalog so legacy catalog.json reads cleanly with 0 K-12 books
  await libFiles.write('catalog.json', JSON.stringify({ version: 'eng-1', updatedAt: now, books: [] } satisfies LibCatalog, null, 2), 'application/json');

  // Build search index across all seeded engineering textbooks
  const built = buildDocs({ books: allBooks, chapters: allChapters, text: allText, catalogue: [] }, { figures: 'text', pages: 'both' });
  const textJobs = built.jobs.map((j) => j.text ?? built.docs[j.doc]!.title);
  let vectors: Float32Array[];
  if (config.apiKeys.length && !process.argv.includes('--offline')) {
    try {
      console.log(`[seed] embedding ${textJobs.length} search rows via ${config.embedModel} (${config.apiKeys.length} keys)...`);
      vectors = await embedTexts(textJobs, { dims: EMBED_DIMS, concurrency: 3, label: 'seed-index' });
    } catch (e: any) {
      console.warn(`[seed] embedding API unavailable (${String(e?.message || e).slice(0, 100)}); using local lexical vectors`);
      vectors = textJobs.map((t) => deterministicVec(t));
    }
  } else {
    vectors = textJobs.map((t) => deterministicVec(t));
  }

  const { data, scale } = quantize(vectors, EMBED_DIMS);
  const meta: IxMeta = {
    format: 1, version: `eng-${Date.now()}`, builtAt: now, model: config.embedModel, dims: EMBED_DIMS, scale,
    books: built.books, docs: built.docs, rowDoc: built.jobs.map((j) => j.doc), rowKind: built.jobs.map((j) => j.kind), paths: built.paths,
  };
  await writeIndex(indexFiles(), meta, data, built.counts);
  console.log(`[seed] seeded ${allBooks.length} engineering books (${allChapters.length} ready chapters), ${built.docs.length} search docs, ${built.jobs.length} vectors into ${libFiles.home}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
