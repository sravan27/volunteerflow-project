/**
 * Demo org seed script — Greenwood Community Center (Enterprise)
 *
 * Covers every org-facing dashboard page with realistic example data.
 *
 * Usage:
 *   cd volunteerflow/backend
 *   node scripts/seed-demo-org.js
 *
 * Requires DATABASE_URL in your .env (or environment).
 * Safe to re-run — uses ON CONFLICT DO NOTHING (plan updated to impact on conflict).
 */

require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const ORG_ID   = 'demo-greenwood-1';
const EMAIL    = 'demo@greenwoodcc.org';
const PASSWORD = 'Demo1234!';
const NOW      = new Date().toISOString();

function d(offsetDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

function dt(offsetDays, time = 'T09:00') {
  return d(offsetDays) + time;
}

function ago(days) {
  const dt = new Date();
  dt.setDate(dt.getDate() - days);
  return dt.toISOString();
}

function jsn(v) {
  return JSON.stringify(v);
}

// ── Table existence check ────────────────────────────────────────────────────
async function tableExists(client, name) {
  const { rows } = await client.query(`SELECT to_regclass($1)`, [name]);
  return rows[0].to_regclass !== null;
}

async function run() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ── 1. Owner account (enterprise / impact plan) ────────────────────────────
    const hash = await bcrypt.hash(PASSWORD, 12);
    await client.query(`
      INSERT INTO users (id, org_id, email, password_hash, full_name, org_name, role, plan, billing_cycle, status,
                         contact_name, contact_email, created_at, email_verified)
      VALUES ($1,$1,$2,$3,'Sarah Mitchell','Greenwood Community Center','admin','impact','annual','active',
              'Sarah Mitchell',$2,$4,true)
      ON CONFLICT (id) DO UPDATE SET plan = 'impact', email_verified = true
    `, [ORG_ID, EMAIL, hash, NOW]);

    // ── 2. Team member ─────────────────────────────────────────────────────────
    const memberHash = await bcrypt.hash('Demo1234!', 12);
    await client.query(`
      INSERT INTO users (id, org_id, email, password_hash, full_name, org_name, role, plan, billing_cycle, status,
                         contact_name, contact_email, created_at, email_verified)
      VALUES ('demo-greenwood-member','demo-greenwood-1','coordinator@greenwoodcc.org',$1,
              'Marcus Lee','Greenwood Community Center','member','impact','annual','active',
              'Marcus Lee','coordinator@greenwoodcc.org',$2,true)
      ON CONFLICT (id) DO NOTHING
    `, [memberHash, NOW]);

    // ── 3. Org settings ────────────────────────────────────────────────────────
    await client.query(`
      INSERT INTO org_settings (id, org_name, email_from_name, email_from_address, website,
        org_email, phone, address, timezone, description, portal_name, portal_subdomain,
        brand_primary, brand_accent, welcome_heading, welcome_subtext, footer_text,
        show_powered_by, updated_at, skills_matching_enabled, onboarding_workflow_enabled,
        reference_checks_enabled, orientation_tracking_enabled, incident_reporting_enabled,
        health_certs_enabled)
      VALUES ($1,'Greenwood Community Center','Greenwood Community Center',
        'hello@greenwoodcc.org','https://greenwoodcc.org','hello@greenwoodcc.org',
        '(555) 234-7890','428 Elm Street, Greenwood, OH 44101','America/New_York',
        'A nonprofit serving Greenwood residents through food assistance, youth education, and community wellness programs since 1987.',
        'Greenwood Volunteer Hub','greenwood','#10b981','#059669',
        'Welcome to Greenwood Community Center',
        'Join us in making Greenwood a better place for everyone. Find upcoming events and sign up to volunteer below.',
        '© 2024 Greenwood Community Center. All rights reserved.',
        true,$2,true,true,true,true,true,true)
      ON CONFLICT (id) DO NOTHING
    `, [ORG_ID, NOW]);

    // ── 4. Programs ────────────────────────────────────────────────────────────
    const programs = [
      { id: 'demo-prog-01', name: 'Food Assistance',           color: '#10b981', icon: '🍱', desc: 'Weekly food bank distributions, pantry support, and emergency food boxes for families in need.' },
      { id: 'demo-prog-02', name: 'Youth Education',           color: '#3b82f6', icon: '📚', desc: 'After-school tutoring, mentorship, and STEM activities for K–8 students in the Greenwood area.' },
      { id: 'demo-prog-03', name: 'Senior Services',           color: '#8b5cf6', icon: '🧓', desc: 'Companion visits, transportation assistance, and wellness check-ins for seniors and assisted-living residents.' },
      { id: 'demo-prog-04', name: 'Community Health',          color: '#ec4899', icon: '💊', desc: 'Health screenings, wellness fairs, and preventive care education for underserved community members.' },
      { id: 'demo-prog-05', name: 'Environmental Stewardship', color: '#059669', icon: '🌿', desc: 'Park cleanups, tree planting, trail maintenance, and environmental education initiatives.' },
    ];
    for (const p of programs) {
      await client.query(`
        INSERT INTO programs (id, org_id, name, description, color, icon, is_active, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,true,$7,$7)
        ON CONFLICT (id) DO NOTHING
      `, [p.id, ORG_ID, p.name, p.desc, p.color, p.icon, NOW]);
    }

    // ── 5. Volunteers (12 total) ───────────────────────────────────────────────
    const volunteers = [
      { id: 'demo-vol-01', first: 'James',    last: 'Carter',    email: 'james.carter@email.com',    phone: '(555) 301-1001', location: 'Greenwood, OH', join: d(-180), skills: ['Food Service','Logistics'],         hours: 124, status: 'ACTIVE' },
      { id: 'demo-vol-02', first: 'Maria',    last: 'Rodriguez', email: 'maria.rodriguez@email.com',  phone: '(555) 301-1002', location: 'Greenwood, OH', join: d(-210), skills: ['Tutoring','Spanish'],              hours: 88,  status: 'ACTIVE' },
      { id: 'demo-vol-03', first: 'David',    last: 'Chen',      email: 'david.chen@email.com',       phone: '(555) 301-1003', location: 'Fairview, OH',  join: d(-90),  skills: ['Construction','Landscaping'],     hours: 56,  status: 'ACTIVE' },
      { id: 'demo-vol-04', first: 'Emily',    last: 'Thompson',  email: 'emily.thompson@email.com',   phone: '(555) 301-1004', location: 'Greenwood, OH', join: d(-14),  skills: ['Event Planning'],                 hours: 0,   status: 'PENDING' },
      { id: 'demo-vol-05', first: 'Robert',   last: 'Johnson',   email: 'robert.johnson@email.com',   phone: '(555) 301-1005', location: 'Greenwood, OH', join: d(-365), skills: ['Driving','First Aid'],            hours: 210, status: 'ACTIVE' },
      { id: 'demo-vol-06', first: 'Lisa',     last: 'Park',      email: 'lisa.park@email.com',        phone: '(555) 301-1006', location: 'Greenwood, OH', join: d(-60),  skills: ['Photography','Social Media'],     hours: 32,  status: 'ACTIVE' },
      { id: 'demo-vol-07', first: 'Marcus',   last: 'Williams',  email: 'marcus.williams@email.com',  phone: '(555) 301-1007', location: 'Fairview, OH',  join: d(-120), skills: ['Mentoring','Sports Coaching'],    hours: 76,  status: 'ACTIVE' },
      { id: 'demo-vol-08', first: 'Jennifer', last: 'Adams',     email: 'jennifer.adams@email.com',   phone: '(555) 301-1008', location: 'Greenwood, OH', join: d(-45),  skills: ['Healthcare','CPR'],               hours: 18,  status: 'ACTIVE' },
      { id: 'demo-vol-09', first: 'Kevin',    last: 'Torres',    email: 'kevin.torres@email.com',     phone: '(555) 301-1009', location: 'Greenwood, OH', join: d(-150), skills: ['Grant Writing','Photography'],    hours: 45,  status: 'ACTIVE' },
      { id: 'demo-vol-10', first: 'Sophie',   last: 'Kim',       email: 'sophie.kim@email.com',       phone: '(555) 301-1010', location: 'Fairview, OH',  join: d(-80),  skills: ['Medical Training','CPR'],        hours: 67,  status: 'ACTIVE' },
      { id: 'demo-vol-11', first: 'Tyler',    last: 'Brooks',    email: 'tyler.brooks@email.com',     phone: '(555) 301-1011', location: 'Greenwood, OH', join: d(-200), skills: ['Construction','Driving'],         hours: 0,   status: 'INACTIVE' },
      { id: 'demo-vol-12', first: 'Grace',    last: 'Okonkwo',   email: 'grace.okonkwo@email.com',    phone: '(555) 301-1012', location: 'Greenwood, OH', join: d(-30),  skills: ['Teaching','Mentoring'],           hours: 33,  status: 'ACTIVE' },
    ];
    for (const v of volunteers) {
      await client.query(`
        INSERT INTO volunteers (id, org_id, first_name, last_name, email, phone, location, join_date, skills, hours_contributed, status, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (id) DO NOTHING
      `, [v.id, ORG_ID, v.first, v.last, v.email, v.phone, v.location, v.join, jsn(v.skills), v.hours, v.status, NOW]);
    }

    // ── 6. Events (8 total, event-06 has multi-shift scheduling data) ─────────
    const shiftEvt06 = [
      { id: 'shift-06a', name: 'Morning Setup & Registration', date: d(35), startTime: '08:00', endTime: '11:00', capacity: 6, role: 'Setup Crew' },
      { id: 'shift-06b', name: 'Afternoon Games & Activities',  date: d(35), startTime: '11:00', endTime: '16:00', capacity: 12, role: 'Activity Lead' },
      { id: 'shift-06c', name: 'Evening Cleanup',               date: d(35), startTime: '16:00', endTime: '18:00', capacity: 4, role: 'Cleanup Crew' },
    ];
    const shiftEvt08 = [
      { id: 'shift-08a', name: 'Morning Distribution',          date: d(-30), startTime: '09:00', endTime: '13:00', capacity: 8, role: 'Distribution Volunteer' },
      { id: 'shift-08b', name: 'Afternoon Sorting',             date: d(-30), startTime: '13:00', endTime: '16:00', capacity: 5, role: 'Sorter' },
    ];

    const events = [
      {
        id: 'demo-evt-01', title: 'Weekly Food Bank Distribution',
        desc: 'Help sort, pack, and distribute food boxes to families in need. Volunteers assist with intake, stocking shelves, and loading vehicles. No experience needed — just a willing heart.',
        cat: 'Food Assistance', loc: 'Greenwood Community Center — Main Hall',
        addr: '428 Elm Street, Greenwood, OH 44101',
        start: dt(7, 'T09:00'), end: dt(7, 'T13:00'), spots: 8, max: 12, status: 'PUBLISHED',
        contact_name: 'Sarah Mitchell', contact_email: EMAIL,
        tags: ['food-bank','families','weekly'], prog: 'demo-prog-01', shifts: [],
      },
      {
        id: 'demo-evt-02', title: 'Youth After-School Tutoring',
        desc: 'Provide one-on-one tutoring to K–8 students in reading, math, and science. Sessions run Monday through Thursday. Background check required — form provided upon signup.',
        cat: 'Education', loc: 'Greenwood Community Center — Room 12B',
        addr: '428 Elm Street, Greenwood, OH 44101',
        start: dt(3, 'T15:30'), end: dt(3, 'T17:30'), spots: 5, max: 8, status: 'PUBLISHED',
        contact_name: 'Maria Rodriguez', contact_email: 'maria.rodriguez@email.com',
        tags: ['education','youth','tutoring'], prog: 'demo-prog-02', shifts: [],
      },
      {
        id: 'demo-evt-03', title: 'Riverside Park Cleanup',
        desc: 'Join us for our quarterly park cleanup along the Greenwood Riverside Trail. Gloves, bags, and refreshments provided. Bring comfortable clothes you don\'t mind getting dirty.',
        cat: 'Environment', loc: 'Riverside Park — Main Entrance',
        addr: '100 River Road, Greenwood, OH 44101',
        start: dt(21, 'T08:00'), end: dt(21, 'T12:00'), spots: 14, max: 20, status: 'PUBLISHED',
        contact_name: 'David Chen', contact_email: 'david.chen@email.com',
        tags: ['environment','cleanup','outdoors'], prog: 'demo-prog-05', shifts: [],
      },
      {
        id: 'demo-evt-04', title: 'Community Health & Wellness Fair',
        desc: 'Annual health fair offering free screenings, wellness resources, and information from local healthcare providers. Volunteers help with registration, booth setup, and guest navigation.',
        cat: 'Health', loc: 'Greenwood High School Gymnasium',
        addr: '900 School Road, Greenwood, OH 44102',
        start: dt(45, 'T10:00'), end: dt(45, 'T16:00'), spots: 18, max: 25, status: 'PUBLISHED',
        contact_name: 'Jennifer Adams', contact_email: 'jennifer.adams@email.com',
        tags: ['health','wellness','community'], prog: 'demo-prog-04', shifts: [],
      },
      {
        id: 'demo-evt-05', title: 'Senior Companion Visits',
        desc: 'Spend time with seniors at Greenwood Manor assisted living facility. Activities include conversation, board games, reading aloud, and light crafts. Makes a huge difference.',
        cat: 'Senior Services', loc: 'Greenwood Manor — Activity Room',
        addr: '55 Maple Drive, Greenwood, OH 44101',
        start: dt(-7, 'T14:00'), end: dt(-7, 'T16:00'), spots: 0, max: 6, status: 'PUBLISHED',
        contact_name: 'Robert Johnson', contact_email: 'robert.johnson@email.com',
        tags: ['seniors','companionship','social'], prog: 'demo-prog-03', shifts: [],
      },
      {
        id: 'demo-evt-06', title: 'Youth Sports Day',
        desc: 'A full day of sports, games, and team-building activities for youth ages 8–16. Volunteers needed for setup, activity leadership, scorekeeping, and cleanup. Great for coaches and athletic volunteers.',
        cat: 'Youth Programs', loc: 'Greenwood Memorial Park',
        addr: '250 Park Avenue, Greenwood, OH 44101',
        start: dt(35, 'T08:00'), end: dt(35, 'T18:00'), spots: 10, max: 22, status: 'PUBLISHED',
        contact_name: 'Marcus Lee', contact_email: 'coordinator@greenwoodcc.org',
        tags: ['youth','sports','outdoors'], prog: 'demo-prog-02', shifts: shiftEvt06,
      },
      {
        id: 'demo-evt-07', title: 'Holiday Food Drive — Planning Meeting',
        desc: 'Planning session for our annual Holiday Food Drive. Discuss logistics, assign team leads, and review last year\'s numbers. All program volunteers welcome.',
        cat: 'Food Assistance', loc: 'Greenwood Community Center — Conference Room',
        addr: '428 Elm Street, Greenwood, OH 44101',
        start: dt(60, 'T18:00'), end: dt(60, 'T20:00'), spots: 20, max: 20, status: 'DRAFT',
        contact_name: 'Sarah Mitchell', contact_email: EMAIL,
        tags: ['food-bank','planning','holiday'], prog: 'demo-prog-01', shifts: [],
      },
      {
        id: 'demo-evt-08', title: 'Winter Clothing Distribution',
        desc: 'Distributed winter coats, gloves, and warm clothing to over 200 community members in need. Volunteers sorted donations, staffed the distribution table, and assisted guests in finding the right sizes.',
        cat: 'Community Outreach', loc: 'Greenwood Community Center — Main Hall',
        addr: '428 Elm Street, Greenwood, OH 44101',
        start: dt(-30, 'T09:00'), end: dt(-30, 'T16:00'), spots: 0, max: 14, status: 'PUBLISHED',
        contact_name: 'Sarah Mitchell', contact_email: EMAIL,
        tags: ['clothing','community','winter'], prog: 'demo-prog-01', shifts: shiftEvt08,
      },
    ];

    for (const e of events) {
      await client.query(`
        INSERT INTO events (id, org_id, title, description, category, location, address,
          start_date, end_date, spots_available, max_volunteers, status, visibility,
          tags, contact_name, contact_email, program_id, shifts, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PUBLIC',$13,$14,$15,$16,$17,$18,$18)
        ON CONFLICT (id) DO NOTHING
      `, [e.id, ORG_ID, e.title, e.desc, e.cat, e.loc, e.addr,
          e.start, e.end, e.spots, e.max, e.status,
          jsn(e.tags), e.contact_name, e.contact_email, e.prog, jsn(e.shifts), NOW]);
    }

    // ── 7. Applications ────────────────────────────────────────────────────────
    const applications = [
      { id: 'demo-app-01', vol: 'demo-vol-01', evt: 'demo-evt-01', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'Happy to help with the food bank again this week!' },
      { id: 'demo-app-02', vol: 'demo-vol-05', evt: 'demo-evt-01', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'I can drive and help load vehicles.' },
      { id: 'demo-app-03', vol: 'demo-vol-02', evt: 'demo-evt-02', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'I tutored here last month and loved it.' },
      { id: 'demo-app-04', vol: 'demo-vol-07', evt: 'demo-evt-02', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'Great with kids, can help with math and reading.' },
      { id: 'demo-app-05', vol: 'demo-vol-03', evt: 'demo-evt-03', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'Bringing my own gloves and tools.' },
      { id: 'demo-app-06', vol: 'demo-vol-06', evt: 'demo-evt-03', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'I can document the event with photos for social media.' },
      { id: 'demo-app-07', vol: 'demo-vol-04', evt: 'demo-evt-04', shift: null,       status: 'PENDING',  stage: 'applied',   msg: 'Excited to help at the health fair!' },
      { id: 'demo-app-08', vol: 'demo-vol-08', evt: 'demo-evt-04', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'I\'m a nurse, happy to assist with screenings.' },
      { id: 'demo-app-09', vol: 'demo-vol-05', evt: 'demo-evt-05', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'I visit Greenwood Manor regularly, they know me.' },
      { id: 'demo-app-10', vol: 'demo-vol-01', evt: 'demo-evt-05', shift: null,       status: 'APPROVED', stage: 'confirmed', msg: 'Love visiting with the seniors.' },
      // Youth Sports Day — shift-based signups (for scheduling page)
      { id: 'demo-app-11', vol: 'demo-vol-07', evt: 'demo-evt-06', shift: 'shift-06a', status: 'APPROVED', stage: 'confirmed', msg: 'I\'ll lead the registration station.' },
      { id: 'demo-app-12', vol: 'demo-vol-03', evt: 'demo-evt-06', shift: 'shift-06a', status: 'APPROVED', stage: 'confirmed', msg: 'Happy to help with setup.' },
      { id: 'demo-app-13', vol: 'demo-vol-01', evt: 'demo-evt-06', shift: 'shift-06b', status: 'APPROVED', stage: 'confirmed', msg: 'I can referee and keep score.' },
      { id: 'demo-app-14', vol: 'demo-vol-12', evt: 'demo-evt-06', shift: 'shift-06b', status: 'APPROVED', stage: 'confirmed', msg: 'Great to work with youth programs!' },
      { id: 'demo-app-15', vol: 'demo-vol-08', evt: 'demo-evt-06', shift: 'shift-06c', status: 'PENDING',  stage: 'applied',   msg: 'Available for cleanup after the event.' },
      // Past event (Winter Clothing Distribution)
      { id: 'demo-app-16', vol: 'demo-vol-02', evt: 'demo-evt-08', shift: 'shift-08a', status: 'APPROVED', stage: 'confirmed', msg: 'I can help guests find the right sizes.' },
      { id: 'demo-app-17', vol: 'demo-vol-09', evt: 'demo-evt-08', shift: 'shift-08a', status: 'APPROVED', stage: 'confirmed', msg: 'Happy to sort donations.' },
      { id: 'demo-app-18', vol: 'demo-vol-10', evt: 'demo-evt-04', shift: null,        status: 'APPROVED', stage: 'confirmed', msg: 'I can run a health screening booth.' },
    ];

    for (const a of applications) {
      await client.query(`
        INSERT INTO applications (id, org_id, volunteer_id, event_id, shift_id, message, status, vetting_stage, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (id) DO NOTHING
      `, [a.id, ORG_ID, a.vol, a.evt, a.shift, a.msg, a.status, a.stage, NOW]);
    }

    // ── 8. Hours log (rich historical data for Analytics) ─────────────────────
    if (await tableExists(client, 'volunteer_hours_log')) {
      const hoursEntries = [
        // Recent months (evts 01–05 and 08)
        { id: 'demo-hrs-01', vol: 'demo-vol-01', evt: 'demo-evt-05', hours: 2,  date: d(-7),   status: 'confirmed', prog: 'demo-prog-03' },
        { id: 'demo-hrs-02', vol: 'demo-vol-05', evt: 'demo-evt-05', hours: 2,  date: d(-7),   status: 'confirmed', prog: 'demo-prog-03' },
        { id: 'demo-hrs-03', vol: 'demo-vol-02', evt: 'demo-evt-08', hours: 4,  date: d(-30),  status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-04', vol: 'demo-vol-09', evt: 'demo-evt-08', hours: 4,  date: d(-30),  status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-05', vol: 'demo-vol-01', evt: 'demo-evt-01', hours: 4,  date: d(-14),  status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-06', vol: 'demo-vol-05', evt: 'demo-evt-01', hours: 4,  date: d(-14),  status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-07', vol: 'demo-vol-07', evt: 'demo-evt-02', hours: 2,  date: d(-10),  status: 'confirmed', prog: 'demo-prog-02' },
        { id: 'demo-hrs-08', vol: 'demo-vol-02', evt: 'demo-evt-02', hours: 2,  date: d(-10),  status: 'confirmed', prog: 'demo-prog-02' },
        // ~2 months ago
        { id: 'demo-hrs-09', vol: 'demo-vol-05', evt: null,          hours: 3,  date: d(-55),  status: 'confirmed', prog: 'demo-prog-03' },
        { id: 'demo-hrs-10', vol: 'demo-vol-01', evt: null,          hours: 4,  date: d(-55),  status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-11', vol: 'demo-vol-03', evt: null,          hours: 5,  date: d(-50),  status: 'confirmed', prog: 'demo-prog-05' },
        { id: 'demo-hrs-12', vol: 'demo-vol-06', evt: null,          hours: 3,  date: d(-48),  status: 'confirmed', prog: 'demo-prog-02' },
        { id: 'demo-hrs-13', vol: 'demo-vol-07', evt: null,          hours: 4,  date: d(-42),  status: 'confirmed', prog: 'demo-prog-02' },
        { id: 'demo-hrs-14', vol: 'demo-vol-10', evt: null,          hours: 4,  date: d(-40),  status: 'confirmed', prog: 'demo-prog-04' },
        // ~3–4 months ago
        { id: 'demo-hrs-15', vol: 'demo-vol-05', evt: null,          hours: 6,  date: d(-90),  status: 'confirmed', prog: 'demo-prog-03' },
        { id: 'demo-hrs-16', vol: 'demo-vol-01', evt: null,          hours: 4,  date: d(-85),  status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-17', vol: 'demo-vol-02', evt: null,          hours: 3,  date: d(-80),  status: 'confirmed', prog: 'demo-prog-02' },
        { id: 'demo-hrs-18', vol: 'demo-vol-07', evt: null,          hours: 5,  date: d(-75),  status: 'confirmed', prog: 'demo-prog-02' },
        { id: 'demo-hrs-19', vol: 'demo-vol-03', evt: null,          hours: 6,  date: d(-70),  status: 'confirmed', prog: 'demo-prog-05' },
        { id: 'demo-hrs-20', vol: 'demo-vol-08', evt: null,          hours: 3,  date: d(-65),  status: 'confirmed', prog: 'demo-prog-04' },
        // ~5–6 months ago
        { id: 'demo-hrs-21', vol: 'demo-vol-05', evt: null,          hours: 8,  date: d(-150), status: 'confirmed', prog: 'demo-prog-03' },
        { id: 'demo-hrs-22', vol: 'demo-vol-01', evt: null,          hours: 5,  date: d(-145), status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-23', vol: 'demo-vol-09', evt: null,          hours: 4,  date: d(-140), status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-24', vol: 'demo-vol-12', evt: null,          hours: 5,  date: d(-130), status: 'confirmed', prog: 'demo-prog-02' },
        { id: 'demo-hrs-25', vol: 'demo-vol-02', evt: null,          hours: 3,  date: d(-120), status: 'confirmed', prog: 'demo-prog-02' },
        // Pending approval
        { id: 'demo-hrs-26', vol: 'demo-vol-04', evt: null,          hours: 3,  date: d(-5),   status: 'pending',   prog: 'demo-prog-04' },
        { id: 'demo-hrs-27', vol: 'demo-vol-12', evt: null,          hours: 4,  date: d(-3),   status: 'pending',   prog: 'demo-prog-02' },
        // ~7–8 months ago (for retention analytics)
        { id: 'demo-hrs-28', vol: 'demo-vol-05', evt: null,          hours: 7,  date: d(-220), status: 'confirmed', prog: 'demo-prog-03' },
        { id: 'demo-hrs-29', vol: 'demo-vol-01', evt: null,          hours: 6,  date: d(-210), status: 'confirmed', prog: 'demo-prog-01' },
        { id: 'demo-hrs-30', vol: 'demo-vol-07', evt: null,          hours: 5,  date: d(-200), status: 'confirmed', prog: 'demo-prog-02' },
      ];
      for (const h of hoursEntries) {
        await client.query(`
          INSERT INTO volunteer_hours_log (id, org_id, volunteer_id, event_id, hours_logged, date, status, program_id, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          ON CONFLICT (id) DO NOTHING
        `, [h.id, ORG_ID, h.vol, h.evt, h.hours, h.date, h.status, h.prog, NOW]);
      }
    }

    // ── 9. Badges ──────────────────────────────────────────────────────────────
    if (await tableExists(client, 'badge_types')) {
      const badgeTypes = [
        { id: 'demo-badge-01', name: 'Super Volunteer',      desc: 'Contributed 100+ volunteer hours',       icon: '🏆', color: '#f59e0b', criteria: '100 or more hours logged' },
        { id: 'demo-badge-02', name: 'First Timer',          desc: 'Completed their very first volunteer shift', icon: '🌱', color: '#10b981', criteria: 'First approved application' },
        { id: 'demo-badge-03', name: 'Team Player',          desc: 'Participated in 5 or more team events',  icon: '🤝', color: '#3b82f6', criteria: '5+ events with other volunteers' },
        { id: 'demo-badge-04', name: 'Community Champion',   desc: 'Recognised for outstanding community impact', icon: '⭐', color: '#8b5cf6', criteria: 'Nominated by program coordinator' },
        { id: 'demo-badge-05', name: 'Safety Leader',        desc: 'Completed all required safety training',  icon: '🛡️', color: '#ef4444', criteria: 'All mandatory training courses completed' },
      ];
      for (const b of badgeTypes) {
        await client.query(`
          INSERT INTO badge_types (id, org_id, name, description, icon, color, criteria, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (id) DO NOTHING
        `, [b.id, ORG_ID, b.name, b.desc, b.icon, b.color, b.criteria, NOW]);
      }

      const issuedBadges = [
        { id: 'demo-ibadge-01', type: 'demo-badge-01', vol: 'demo-vol-05', name: 'Robert Johnson', note: '200+ hours — an extraordinary commitment to the Greenwood community.' },
        { id: 'demo-ibadge-02', type: 'demo-badge-01', vol: 'demo-vol-01', name: 'James Carter',   note: 'Surpassed 100 hours of food bank service.' },
        { id: 'demo-ibadge-03', type: 'demo-badge-02', vol: 'demo-vol-04', name: 'Emily Thompson', note: 'Welcome to the team, Emily!' },
        { id: 'demo-ibadge-04', type: 'demo-badge-02', vol: 'demo-vol-12', name: 'Grace Okonkwo',  note: 'Great first event at Youth Tutoring!' },
        { id: 'demo-ibadge-05', type: 'demo-badge-03', vol: 'demo-vol-02', name: 'Maria Rodriguez',note: 'Consistent presence across Youth Education events.' },
        { id: 'demo-ibadge-06', type: 'demo-badge-03', vol: 'demo-vol-07', name: 'Marcus Williams',note: 'Five events completed — always shows up.' },
        { id: 'demo-ibadge-07', type: 'demo-badge-04', vol: 'demo-vol-05', name: 'Robert Johnson', note: 'Nominated by Sarah Mitchell for exceptional senior companion service.' },
        { id: 'demo-ibadge-08', type: 'demo-badge-04', vol: 'demo-vol-02', name: 'Maria Rodriguez',note: 'Nominated for dedication to youth literacy.' },
        { id: 'demo-ibadge-09', type: 'demo-badge-05', vol: 'demo-vol-08', name: 'Jennifer Adams', note: 'All training modules complete including CPR recertification.' },
        { id: 'demo-ibadge-10', type: 'demo-badge-05', vol: 'demo-vol-10', name: 'Sophie Kim',     note: 'Medical training background — all courses passed.' },
      ];
      for (const b of issuedBadges) {
        await client.query(`
          INSERT INTO issued_badges (id, org_id, badge_type_id, volunteer_id, volunteer_name, issued_by_id, issued_by_name, note, issued_at)
          VALUES ($1,$2,$3,$4,$5,$6,'Sarah Mitchell',$7,$8)
          ON CONFLICT (id) DO NOTHING
        `, [b.id, ORG_ID, b.type, b.vol, b.name, ORG_ID, b.note, NOW]);
      }
    }

    // ── 10. Training ───────────────────────────────────────────────────────────
    if (await tableExists(client, 'training_courses')) {
      const courses = [
        {
          id: 'demo-course-01', title: 'Volunteer Safety & Emergency Procedures',
          desc: 'Essential safety training covering emergency protocols, first aid basics, and incident reporting. Required for all new volunteers before their first shift.',
          category: 'Safety', color: '#ef4444', mins: 45, published: true,
          sections: [
            { id: 'sec-01a', title: 'Emergency Response Basics', type: 'text', content: 'Learn the steps to take in a medical emergency, fire, or severe weather situation.' },
            { id: 'sec-01b', title: 'Incident Reporting',        type: 'text', content: 'How to document and report accidents, injuries, or near-miss events.' },
            { id: 'sec-01c', title: 'Safety Quiz',               type: 'quiz', content: 'Test your understanding of emergency procedures.' },
          ],
        },
        {
          id: 'demo-course-02', title: 'Food Handler Safety',
          desc: 'Covers safe food handling, temperature control, hygiene requirements, and cross-contamination prevention. Required for Food Assistance program volunteers.',
          category: 'Food Safety', color: '#f59e0b', mins: 30, published: true,
          sections: [
            { id: 'sec-02a', title: 'Hygiene & Handwashing',       type: 'text', content: 'Proper techniques to prevent contamination during food handling.' },
            { id: 'sec-02b', title: 'Temperature & Storage',       type: 'text', content: 'Safe temperature ranges and proper food storage methods.' },
            { id: 'sec-02c', title: 'Food Handler Certification',  type: 'quiz', content: 'Complete the quiz to receive your food handler credential.' },
          ],
        },
        {
          id: 'demo-course-03', title: 'Child & Youth Protection Training',
          desc: 'Mandatory training for all volunteers working with minors. Covers appropriate boundaries, recognising warning signs, and mandatory reporting obligations.',
          category: 'Compliance', color: '#8b5cf6', mins: 60, published: true,
          sections: [
            { id: 'sec-03a', title: 'Appropriate Boundaries',      type: 'text', content: 'Understanding professional boundaries when working with children.' },
            { id: 'sec-03b', title: 'Recognising Abuse',           type: 'text', content: 'Warning signs and how to respond appropriately.' },
            { id: 'sec-03c', title: 'Mandatory Reporting',         type: 'text', content: 'Your legal and ethical obligations as a volunteer.' },
            { id: 'sec-03d', title: 'Certification Quiz',          type: 'quiz', content: 'Must pass with 80% or above to receive certification.' },
          ],
        },
        {
          id: 'demo-course-04', title: 'Effective Volunteer Communication',
          desc: 'Practical communication skills for working with diverse community members, active listening techniques, and de-escalation strategies.',
          category: 'Skills', color: '#3b82f6', mins: 25, published: true,
          sections: [
            { id: 'sec-04a', title: 'Active Listening',            type: 'text', content: 'Techniques to ensure community members feel heard and respected.' },
            { id: 'sec-04b', title: 'Working with Diverse Groups', type: 'text', content: 'Cultural sensitivity and inclusive communication.' },
          ],
        },
      ];
      for (const c of courses) {
        await client.query(`
          INSERT INTO training_courses (id, org_id, title, description, category, color, estimated_minutes, sections, published, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
          ON CONFLICT (id) DO NOTHING
        `, [c.id, ORG_ID, c.title, c.desc, c.category, c.color, c.mins, jsn(c.sections), c.published, NOW]);
      }

      // Completions — active volunteers have completed required courses
      const completions = [
        { id: 'demo-comp-01', course: 'demo-course-01', vol: 'demo-vol-01', name: 'James Carter',    at: ago(160) },
        { id: 'demo-comp-02', course: 'demo-course-01', vol: 'demo-vol-02', name: 'Maria Rodriguez', at: ago(190) },
        { id: 'demo-comp-03', course: 'demo-course-01', vol: 'demo-vol-05', name: 'Robert Johnson',  at: ago(340) },
        { id: 'demo-comp-04', course: 'demo-course-01', vol: 'demo-vol-07', name: 'Marcus Williams', at: ago(100) },
        { id: 'demo-comp-05', course: 'demo-course-01', vol: 'demo-vol-08', name: 'Jennifer Adams',  at: ago(40) },
        { id: 'demo-comp-06', course: 'demo-course-01', vol: 'demo-vol-10', name: 'Sophie Kim',      at: ago(75) },
        { id: 'demo-comp-07', course: 'demo-course-02', vol: 'demo-vol-01', name: 'James Carter',    at: ago(155) },
        { id: 'demo-comp-08', course: 'demo-course-02', vol: 'demo-vol-05', name: 'Robert Johnson',  at: ago(330) },
        { id: 'demo-comp-09', course: 'demo-course-02', vol: 'demo-vol-09', name: 'Kevin Torres',    at: ago(130) },
        { id: 'demo-comp-10', course: 'demo-course-03', vol: 'demo-vol-02', name: 'Maria Rodriguez', at: ago(185) },
        { id: 'demo-comp-11', course: 'demo-course-03', vol: 'demo-vol-07', name: 'Marcus Williams', at: ago(110) },
        { id: 'demo-comp-12', course: 'demo-course-03', vol: 'demo-vol-12', name: 'Grace Okonkwo',   at: ago(25) },
        { id: 'demo-comp-13', course: 'demo-course-04', vol: 'demo-vol-08', name: 'Jennifer Adams',  at: ago(35) },
        { id: 'demo-comp-14', course: 'demo-course-04', vol: 'demo-vol-10', name: 'Sophie Kim',      at: ago(70) },
      ];
      for (const c of completions) {
        await client.query(`
          INSERT INTO training_completions (id, org_id, course_id, volunteer_id, volunteer_name, completed_at, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT (id) DO NOTHING
        `, [c.id, ORG_ID, c.course, c.vol, c.name, c.at, NOW]);
      }

      // Assignments — pending courses for newer volunteers
      const assignments = [
        { id: 'demo-assign-01', course: 'demo-course-01', vol: 'demo-vol-04', name: 'Emily Thompson', type: 'volunteer', due: d(14) },
        { id: 'demo-assign-02', course: 'demo-course-02', vol: 'demo-vol-04', name: 'Emily Thompson', type: 'volunteer', due: d(14) },
        { id: 'demo-assign-03', course: 'demo-course-01', vol: 'demo-vol-12', name: 'Grace Okonkwo',  type: 'volunteer', due: d(7) },
        { id: 'demo-assign-04', course: 'demo-course-04', vol: 'demo-vol-12', name: 'Grace Okonkwo',  type: 'volunteer', due: d(7) },
        { id: 'demo-assign-05', course: 'demo-course-03', vol: 'demo-vol-08', name: 'Jennifer Adams', type: 'volunteer', due: d(30) },
      ];
      for (const a of assignments) {
        await client.query(`
          INSERT INTO training_assignments (id, org_id, course_id, person_id, person_name, person_type, due_date)
          VALUES ($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT (course_id, person_id, person_type) DO NOTHING
        `, [a.id, ORG_ID, a.course, a.vol, a.name, a.type, a.due]);
      }
    }

    // ── 11. Certifications ─────────────────────────────────────────────────────
    if (await tableExists(client, 'certification_types')) {
      const certTypes = [
        { id: 'demo-cert-type-01', name: 'CPR / First Aid Certification', desc: 'American Heart Association CPR and First Aid course. Required for Health and Senior Services program volunteers.', authority: 'American Heart Association', days: 730, mandatory: true },
        { id: 'demo-cert-type-02', name: 'Food Handler Certificate',        desc: 'State-approved food handler certification. Required for all Food Assistance program volunteers.',                 authority: 'Ohio Dept. of Health',      days: 365, mandatory: true },
        { id: 'demo-cert-type-03', name: 'Child Protection Certification',  desc: 'Background-check cleared and child protection trained. Required for Youth Education program volunteers.',         authority: 'Greenwood Community Center', days: 730, mandatory: true },
        { id: 'demo-cert-type-04', name: 'OSHA 10 — General Industry',      desc: 'Basic occupational safety certification. Recommended for volunteers in construction or manual-labour roles.',       authority: 'OSHA',                      days: null, mandatory: false },
      ];
      for (const ct of certTypes) {
        await client.query(`
          INSERT INTO certification_types (id, org_id, name, description, issuing_authority, validity_days, is_mandatory, created_by, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)
          ON CONFLICT (id) DO NOTHING
        `, [ct.id, ORG_ID, ct.name, ct.desc, ct.authority, ct.days, ct.mandatory, ORG_ID, NOW]);
      }

      const volCerts = [
        { id: 'demo-vcert-01', vol: 'demo-vol-05', type: 'demo-cert-type-01', issue: d(-300), expiry: d(430),  verified: true,  notes: 'AHA BLS Provider card on file.' },
        { id: 'demo-vcert-02', vol: 'demo-vol-08', type: 'demo-cert-type-01', issue: d(-60),  expiry: d(670),  verified: true,  notes: 'Current RN — CPR recertified annually.' },
        { id: 'demo-vcert-03', vol: 'demo-vol-10', type: 'demo-cert-type-01', issue: d(-40),  expiry: d(690),  verified: true,  notes: 'Paramedic cert on file.' },
        { id: 'demo-vcert-04', vol: 'demo-vol-01', type: 'demo-cert-type-02', issue: d(-150), expiry: d(215),  verified: true,  notes: 'Certificate scanned and on file.' },
        { id: 'demo-vcert-05', vol: 'demo-vol-05', type: 'demo-cert-type-02', issue: d(-320), expiry: d(45),   verified: true,  notes: 'Due for renewal soon — remind Robert.' },
        { id: 'demo-vcert-06', vol: 'demo-vol-09', type: 'demo-cert-type-02', issue: d(-130), expiry: d(235),  verified: true,  notes: '' },
        { id: 'demo-vcert-07', vol: 'demo-vol-02', type: 'demo-cert-type-03', issue: d(-180), expiry: d(550),  verified: true,  notes: 'Background check passed.' },
        { id: 'demo-vcert-08', vol: 'demo-vol-07', type: 'demo-cert-type-03', issue: d(-100), expiry: d(630),  verified: true,  notes: '' },
        { id: 'demo-vcert-09', vol: 'demo-vol-12', type: 'demo-cert-type-03', issue: d(-20),  expiry: d(710),  verified: false, notes: 'Pending coordinator review.' },
        { id: 'demo-vcert-10', vol: 'demo-vol-03', type: 'demo-cert-type-04', issue: d(-200), expiry: null,    verified: true,  notes: 'OSHA card on file.' },
      ];
      for (const vc of volCerts) {
        await client.query(`
          INSERT INTO volunteer_certifications (id, org_id, volunteer_id, cert_type_id, issue_date, expiry_date, verified, notes, created_by, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
          ON CONFLICT (id) DO NOTHING
        `, [vc.id, ORG_ID, vc.vol, vc.type, vc.issue, vc.expiry, vc.verified, vc.notes, ORG_ID, NOW]);
      }
    }

    // ── 12. Waivers ────────────────────────────────────────────────────────────
    if (await tableExists(client, 'waiver_templates')) {
      const waiverTemplates = [
        {
          id: 'demo-waiver-01', name: 'General Volunteer Waiver & Release',
          content: `VOLUNTEER WAIVER AND RELEASE OF LIABILITY

I, the undersigned, acknowledge that I am voluntarily participating in activities organised by Greenwood Community Center ("the Organisation"). I understand there may be risks involved in volunteering.

In consideration for being permitted to participate in volunteer activities, I agree to:

1. Release and forever discharge the Organisation from any claims arising from my participation.
2. Acknowledge that I am physically capable of performing the volunteer tasks I have agreed to.
3. Follow all safety guidelines provided by the Organisation.
4. Report any injuries or incidents to the volunteer coordinator immediately.

I have read this agreement and fully understand its terms.`,
          required: true, active: true, sig: true, date: true, version: 1,
        },
        {
          id: 'demo-waiver-02', name: 'Outdoor Activity Waiver',
          content: `OUTDOOR ACTIVITY LIABILITY WAIVER

This waiver applies to all outdoor volunteer activities including park cleanups, trail maintenance, and environmental events.

I understand that outdoor activities carry additional risks including but not limited to:
- Uneven terrain and trip hazards
- Exposure to weather conditions
- Contact with plants, soil, and water

By signing below, I accept these risks and agree to follow all safety instructions provided by event coordinators.

I also confirm that I am wearing appropriate footwear and clothing for outdoor work.`,
          required: true, active: true, sig: true, date: true, version: 1,
        },
        {
          id: 'demo-waiver-03', name: 'Photo & Media Release',
          content: `PHOTO AND MEDIA RELEASE

I grant Greenwood Community Center the right to photograph, film, and record me during volunteer activities. I consent to the use of my image, likeness, and voice in:

- Organisation newsletters and annual reports
- Social media platforms (Facebook, Instagram, LinkedIn)
- Website and promotional materials
- Grant applications and donor communications

I waive any right to inspect or approve the finished product. No compensation will be provided.

This release is non-revocable and applies to all future volunteer activities unless I notify the organisation in writing.`,
          required: false, active: true, sig: false, date: false, version: 2,
        },
      ];
      for (const wt of waiverTemplates) {
        await client.query(`
          INSERT INTO waiver_templates (id, org_id, name, content, version, is_required, is_active, require_signature, require_date, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
          ON CONFLICT (id) DO NOTHING
        `, [wt.id, ORG_ID, wt.name, wt.content, wt.version, wt.required, wt.active, wt.sig, wt.date, NOW]);
      }

      const signatures = [
        { id: 'demo-wsig-01', tmpl: 'demo-waiver-01', vol: 'demo-vol-01', name: 'James Carter',    email: 'james.carter@email.com',    at: ago(180) },
        { id: 'demo-wsig-02', tmpl: 'demo-waiver-01', vol: 'demo-vol-02', name: 'Maria Rodriguez', email: 'maria.rodriguez@email.com',  at: ago(210) },
        { id: 'demo-wsig-03', tmpl: 'demo-waiver-01', vol: 'demo-vol-05', name: 'Robert Johnson',  email: 'robert.johnson@email.com',   at: ago(365) },
        { id: 'demo-wsig-04', tmpl: 'demo-waiver-01', vol: 'demo-vol-07', name: 'Marcus Williams', email: 'marcus.williams@email.com',  at: ago(120) },
        { id: 'demo-wsig-05', tmpl: 'demo-waiver-01', vol: 'demo-vol-08', name: 'Jennifer Adams',  email: 'jennifer.adams@email.com',   at: ago(45) },
        { id: 'demo-wsig-06', tmpl: 'demo-waiver-01', vol: 'demo-vol-10', name: 'Sophie Kim',      email: 'sophie.kim@email.com',       at: ago(80) },
        { id: 'demo-wsig-07', tmpl: 'demo-waiver-01', vol: 'demo-vol-12', name: 'Grace Okonkwo',   email: 'grace.okonkwo@email.com',    at: ago(30) },
        { id: 'demo-wsig-08', tmpl: 'demo-waiver-02', vol: 'demo-vol-03', name: 'David Chen',      email: 'david.chen@email.com',       at: ago(90) },
        { id: 'demo-wsig-09', tmpl: 'demo-waiver-02', vol: 'demo-vol-06', name: 'Lisa Park',       email: 'lisa.park@email.com',        at: ago(60) },
        { id: 'demo-wsig-10', tmpl: 'demo-waiver-03', vol: 'demo-vol-06', name: 'Lisa Park',       email: 'lisa.park@email.com',        at: ago(58) },
        { id: 'demo-wsig-11', tmpl: 'demo-waiver-03', vol: 'demo-vol-09', name: 'Kevin Torres',    email: 'kevin.torres@email.com',     at: ago(148) },
      ];
      for (const s of signatures) {
        await client.query(`
          INSERT INTO waiver_signatures (id, org_id, waiver_template_id, waiver_version, volunteer_id, volunteer_name, volunteer_email, signed_at, ip_address, signature_data, signed_date)
          VALUES ($1,$2,$3,1,$4,$5,$6,$7,'127.0.0.1','[digital signature]',$8)
          ON CONFLICT (id) DO NOTHING
        `, [s.id, ORG_ID, s.tmpl, s.vol, s.name, s.email, s.at, d(-1)]);
      }
    }

    // ── 13. Files & Folders ────────────────────────────────────────────────────
    if (await tableExists(client, 'folders')) {
      const folders = [
        { id: 'demo-folder-01', name: 'Training Materials', color: '#3b82f6' },
        { id: 'demo-folder-02', name: 'Event Resources',    color: '#10b981' },
        { id: 'demo-folder-03', name: 'Volunteer Forms',    color: '#f59e0b' },
      ];
      for (const f of folders) {
        await client.query(`
          INSERT INTO folders (id, org_id, name, color, created_at)
          VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (id) DO NOTHING
        `, [f.id, ORG_ID, f.name, f.color, NOW]);
      }

      const files = [
        { id: 'demo-file-01', name: 'Safety & Emergency Procedures Handbook.pdf', type: 'document', size: '1.2 MB', folder: 'demo-folder-01', url: '' },
        { id: 'demo-file-02', name: 'Food Handler Training Slides.pdf',            type: 'document', size: '840 KB', folder: 'demo-folder-01', url: '' },
        { id: 'demo-file-03', name: 'Child Protection Policy.pdf',                 type: 'document', size: '520 KB', folder: 'demo-folder-01', url: '' },
        { id: 'demo-file-04', name: 'Youth Sports Day — Volunteer Brief.pdf',      type: 'document', size: '380 KB', folder: 'demo-folder-02', url: '' },
        { id: 'demo-file-05', name: 'Riverside Cleanup Map 2024.png',              type: 'image',    size: '2.1 MB', folder: 'demo-folder-02', url: '' },
        { id: 'demo-file-06', name: 'Health Fair Setup Guide.pdf',                 type: 'document', size: '615 KB', folder: 'demo-folder-02', url: '' },
        { id: 'demo-file-07', name: 'Event Photography — Greenwood Fair 2024.zip', type: 'other',    size: '48 MB',  folder: 'demo-folder-02', url: '' },
        { id: 'demo-file-08', name: 'Volunteer Application Form.pdf',               type: 'document', size: '245 KB', folder: 'demo-folder-03', url: '' },
        { id: 'demo-file-09', name: 'New Volunteer Orientation Checklist.docx',    type: 'document', size: '190 KB', folder: 'demo-folder-03', url: '' },
        { id: 'demo-file-10', name: 'Annual Volunteer Impact Report 2024.pdf',     type: 'document', size: '3.4 MB', folder: null,             url: '' },
      ];
      for (const f of files) {
        await client.query(`
          INSERT INTO files (id, org_id, name, type, size, folder_id, url, storage_path, uploaded_by, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,'',$8,$9)
          ON CONFLICT (id) DO NOTHING
        `, [f.id, ORG_ID, f.name, f.type, f.size, f.folder, f.url, 'Sarah Mitchell', NOW]);
      }
    }

    // ── 14. Sent messages ──────────────────────────────────────────────────────
    if (await tableExists(client, 'sent_messages')) {
      const sentMessages = [
        { id: 'demo-msg-01', channel: 'email', subject: 'Upcoming: Weekly Food Bank — This Saturday',         body: 'Hi volunteers, just a reminder about Saturday\'s food bank distribution. See you at 9am!', recipients: 6,  at: ago(14),  status: 'delivered' },
        { id: 'demo-msg-02', channel: 'email', subject: 'Thank you — Riverside Park Cleanup was a success!',  body: 'Amazing work from our team on Saturday. We collected over 300 lbs of debris!',             recipients: 14, at: ago(21),  status: 'delivered' },
        { id: 'demo-msg-03', channel: 'email', subject: 'New Opportunity: Youth Sports Day — Sign Up Now',    body: 'We have a new event coming up and need your help. Sign up via your volunteer portal.',      recipients: 10, at: ago(3),   status: 'delivered' },
        { id: 'demo-msg-04', channel: 'sms',   subject: '',                                                    body: 'Reminder: Food Bank tomorrow 9am @ Greenwood Community Center. See you there! — Greenwood CC', recipients: 4,  at: ago(7),   status: 'delivered' },
        { id: 'demo-msg-05', channel: 'email', subject: 'Welcome to Greenwood Community Center!',              body: 'Welcome to the team, Emily and Grace. We\'re excited to have you.',                         recipients: 2,  at: ago(30),  status: 'delivered' },
        { id: 'demo-msg-06', channel: 'email', subject: 'Winter Clothing Drive — Thank You!',                  body: 'We distributed over 200 clothing items to community members in need. Thank you!',           recipients: 6,  at: ago(28),  status: 'delivered' },
      ];
      for (const m of sentMessages) {
        await client.query(`
          INSERT INTO sent_messages (id, org_id, channel, subject, body, recipients, sent_at, status)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (id) DO NOTHING
        `, [m.id, ORG_ID, m.channel, m.subject, m.body, m.recipients, m.at, m.status]);
      }

      // Scheduled (pending) message
      if (await tableExists(client, 'scheduled_messages')) {
        await client.query(`
          INSERT INTO scheduled_messages (id, org_id, channel, subject, body, recipient_mode, scheduled_for, status, created_at)
          VALUES ('demo-sched-01',$1,'email','Reminder: Youth Sports Day is coming up!',
            'Hi everyone, just a reminder that Youth Sports Day is in two weeks. We still have spots available in the Afternoon shift — sign up today!',
            'all',$2,'pending',$3)
          ON CONFLICT (id) DO NOTHING
        `, [ORG_ID, new Date(Date.now() + 14 * 86400000).toISOString(), NOW]);
      }
    }

    // ── 15. Announcements (Chat page) ─────────────────────────────────────────
    if (await tableExists(client, 'announcements')) {
      const announcements = [
        { id: 'demo-ann-01', title: 'Welcome to our new volunteer portal!', body: 'We\'ve upgraded to a new volunteer management system. Log in to see your hours, upcoming events, and badges. Reach out if you have questions.', pinned: true, created_by: 'Sarah Mitchell' },
        { id: 'demo-ann-02', title: 'New Safety Training Required by March 31',   body: 'All active volunteers must complete the updated Safety & Emergency Procedures course by end of March. Access it from your Training tab.',      pinned: false, created_by: 'Sarah Mitchell' },
        { id: 'demo-ann-03', title: 'Record Volunteer Turnout in 2024!',            body: 'Thanks to all 210+ volunteers who gave their time in 2024. You contributed over 4,200 hours — an all-time record for Greenwood CC!',      pinned: false, created_by: 'Marcus Lee' },
      ];
      for (const a of announcements) {
        await client.query(`
          INSERT INTO announcements (id, org_id, title, body, pinned, created_by, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$7)
          ON CONFLICT (id) DO NOTHING
        `, [a.id, ORG_ID, a.title, a.body, a.pinned, a.created_by, NOW]);
      }
    }

    // ── 16. Automations ────────────────────────────────────────────────────────
    if (await tableExists(client, 'automation_workflows')) {
      const workflows = [
        {
          id: 'demo-wf-01', name: 'Welcome New Volunteer',
          desc: 'Sends a welcome email when a volunteer application is approved.',
          trigger: 'application_approved',
          triggerConfig: { event: 'application_approved' },
          conditions: [],
          actions: [{ type: 'send_email', config: { template_id: 'tpl_application_approved', recipient: 'volunteer' } }],
          active: true, count: 24, lastRun: ago(1),
        },
        {
          id: 'demo-wf-02', name: '24-Hour Event Reminder',
          desc: 'Sends a reminder email 24 hours before each scheduled shift.',
          trigger: 'shift_reminder_24h',
          triggerConfig: { hours_before: 24 },
          conditions: [],
          actions: [{ type: 'send_email', config: { template_id: 'tpl_event_reminder_24h', recipient: 'volunteer' } }],
          active: true, count: 48, lastRun: ago(1),
        },
        {
          id: 'demo-wf-03', name: 'No-Show Follow-Up',
          desc: 'Sends a check-in message if a volunteer did not attend a shift and flags them for coordinator review.',
          trigger: 'volunteer_no_show',
          triggerConfig: { hours_after: 2 },
          conditions: [{ field: 'applications.status', op: 'eq', value: 'APPROVED' }],
          actions: [
            { type: 'send_email',   config: { template: 'We missed you at [Event Name]! Please let us know if everything is okay.', recipient: 'volunteer' } },
            { type: 'update_field', config: { field: 'vetting_stage', value: 'no_show_review' } },
          ],
          active: true, count: 5, lastRun: ago(7),
        },
        {
          id: 'demo-wf-04', name: 'Hours Milestone Badge Award',
          desc: 'Automatically issues the appropriate milestone badge when a volunteer reaches a hours threshold.',
          trigger: 'milestone_reached',
          triggerConfig: { type: 'hours' },
          conditions: [],
          actions: [{ type: 'issue_badge', config: { badge_source: 'system_milestone' } }],
          active: false, count: 8, lastRun: ago(14),
        },
      ];
      for (const wf of workflows) {
        await client.query(`
          INSERT INTO automation_workflows (id, org_id, name, description, is_active, trigger_type, trigger_config, conditions, actions, execution_count, last_executed_at, created_by, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)
          ON CONFLICT (id) DO NOTHING
        `, [wf.id, ORG_ID, wf.name, wf.desc, wf.active, wf.trigger, jsn(wf.triggerConfig), jsn(wf.conditions), jsn(wf.actions), wf.count, wf.lastRun, ORG_ID, NOW]);
      }

      // Automation logs
      if (await tableExists(client, 'automation_logs')) {
        const logs = [
          { id: 'demo-wflog-01', wf: 'demo-wf-01', wfName: 'Welcome New Volunteer',   trigger: 'application_approved', status: 'success', ms: 220, ago_days: 1 },
          { id: 'demo-wflog-02', wf: 'demo-wf-01', wfName: 'Welcome New Volunteer',   trigger: 'application_approved', status: 'success', ms: 195, ago_days: 3 },
          { id: 'demo-wflog-03', wf: 'demo-wf-02', wfName: '24-Hour Event Reminder',  trigger: 'shift_reminder_24h',  status: 'success', ms: 310, ago_days: 1 },
          { id: 'demo-wflog-04', wf: 'demo-wf-02', wfName: '24-Hour Event Reminder',  trigger: 'shift_reminder_24h',  status: 'success', ms: 285, ago_days: 2 },
          { id: 'demo-wflog-05', wf: 'demo-wf-03', wfName: 'No-Show Follow-Up',       trigger: 'volunteer_no_show',   status: 'success', ms: 410, ago_days: 7 },
          { id: 'demo-wflog-06', wf: 'demo-wf-04', wfName: 'Hours Milestone Badge',   trigger: 'milestone_reached',   status: 'success', ms: 180, ago_days: 14 },
        ];
        for (const l of logs) {
          const startedAt = ago(l.ago_days);
          const completedAt = new Date(new Date(startedAt).getTime() + l.ms).toISOString();
          await client.query(`
            INSERT INTO automation_logs (id, org_id, workflow_id, workflow_name, trigger_type, trigger_data, status, actions_result, started_at, completed_at, duration_ms)
            VALUES ($1,$2,$3,$4,$5,'{}','success','[]',$6,$7,$8)
            ON CONFLICT (id) DO NOTHING
          `, [l.id, ORG_ID, l.wf, l.wfName, l.trigger, startedAt, completedAt, l.ms]);
        }
      }
    }

    // ── 17. People — Members, Employees, Groups ────────────────────────────────
    if (await tableExists(client, 'members')) {
      const members = [
        { id: 'demo-mem-01', name: 'Patricia Walsh',   email: 'p.walsh@email.com',    phone: '(555) 400-1001', type: 'sustaining',   status: 'active' },
        { id: 'demo-mem-02', name: 'Gerald Hoffman',   email: 'g.hoffman@email.com',  phone: '(555) 400-1002', type: 'standard',     status: 'active' },
        { id: 'demo-mem-03', name: 'Anita Sharma',     email: 'a.sharma@email.com',   phone: '(555) 400-1003', type: 'sustaining',   status: 'active' },
        { id: 'demo-mem-04', name: 'Douglas Nguyen',   email: 'd.nguyen@email.com',   phone: '(555) 400-1004', type: 'standard',     status: 'inactive' },
        { id: 'demo-mem-05', name: 'Carolyn Osei',     email: 'c.osei@email.com',     phone: '(555) 400-1005', type: 'honorary',     status: 'active' },
      ];
      for (const m of members) {
        await client.query(`
          INSERT INTO members (id, org_id, name, email, phone, membership_type, status, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (id) DO NOTHING
        `, [m.id, ORG_ID, m.name, m.email, m.phone, m.type, m.status, NOW]);
      }
    }

    if (await tableExists(client, 'employees')) {
      const employees = [
        { id: 'demo-emp-01', name: 'Sarah Mitchell',   email: EMAIL,                       phone: '(555) 234-7890', dept: 'Leadership',    title: 'Executive Director',          status: 'active' },
        { id: 'demo-emp-02', name: 'Marcus Lee',        email: 'coordinator@greenwoodcc.org', phone: '(555) 234-7891', dept: 'Programs',      title: 'Volunteer Coordinator',       status: 'active' },
        { id: 'demo-emp-03', name: 'Denise Okafor',     email: 'd.okafor@greenwoodcc.org',   phone: '(555) 234-7892', dept: 'Outreach',       title: 'Community Outreach Manager', status: 'active' },
      ];
      for (const e of employees) {
        await client.query(`
          INSERT INTO employees (id, org_id, name, email, phone, department, title, status, created_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          ON CONFLICT (id) DO NOTHING
        `, [e.id, ORG_ID, e.name, e.email, e.phone, e.dept, e.title, e.status, NOW]);
      }
    }

    if (await tableExists(client, 'people_groups')) {
      const groups = [
        { id: 'demo-group-01', name: 'Youth Leaders Club',     slug: 'youth-leaders',    color: '#3b82f6' },
        { id: 'demo-group-02', name: 'Senior Friends Circle',  slug: 'senior-friends',   color: '#8b5cf6' },
      ];
      for (const g of groups) {
        await client.query(`
          INSERT INTO people_groups (id, org_id, name, slug, color, created_at)
          VALUES ($1,$2,$3,$4,$5,$6)
          ON CONFLICT (id) DO NOTHING
        `, [g.id, ORG_ID, g.name, g.slug, g.color, NOW]);
      }

      if (await tableExists(client, 'group_members')) {
        const groupMembers = [
          { id: 'demo-gm-01', group: 'demo-group-01', name: 'Jaylen Carter',   email: 'jcarter@email.com',  phone: '', status: 'active' },
          { id: 'demo-gm-02', group: 'demo-group-01', name: 'Priya Mehta',     email: 'pmehta@email.com',   phone: '', status: 'active' },
          { id: 'demo-gm-03', group: 'demo-group-01', name: 'Finn O\'Reilly',  email: 'foreilly@email.com', phone: '', status: 'active' },
          { id: 'demo-gm-04', group: 'demo-group-02', name: 'Dorothy Simmons', email: 'dsimmons@email.com', phone: '(555) 500-1001', status: 'active' },
          { id: 'demo-gm-05', group: 'demo-group-02', name: 'Earl Patterson',  email: 'epatterson@email.com', phone: '(555) 500-1002', status: 'active' },
          { id: 'demo-gm-06', group: 'demo-group-02', name: 'Ruth Alvarez',    email: 'ralvarez@email.com', phone: '(555) 500-1003', status: 'inactive' },
        ];
        for (const gm of groupMembers) {
          await client.query(`
            INSERT INTO group_members (id, org_id, group_id, name, email, phone, status, joined_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            ON CONFLICT (id) DO NOTHING
          `, [gm.id, ORG_ID, gm.group, gm.name, gm.email, gm.phone, gm.status, NOW]);
        }
      }
    }

    // ── 18. Background checks (Vetting page) ──────────────────────────────────
    if (await tableExists(client, 'background_check_runs')) {
      const bgcRuns = [
        { id: 'demo-bgc-01', vol: 'demo-vol-02', provider: 'checkr', status: 'clear',      candidate: 'chk_cand_m2r',  report: 'chk_rep_m2r',  completedAgo: 170 },
        { id: 'demo-bgc-02', vol: 'demo-vol-05', provider: 'checkr', status: 'clear',      candidate: 'chk_cand_r5j',  report: 'chk_rep_r5j',  completedAgo: 340 },
        { id: 'demo-bgc-03', vol: 'demo-vol-07', provider: 'checkr', status: 'clear',      candidate: 'chk_cand_m7w',  report: 'chk_rep_m7w',  completedAgo: 110 },
        { id: 'demo-bgc-04', vol: 'demo-vol-12', provider: 'checkr', status: 'processing', candidate: 'chk_cand_g12o', report: null,            completedAgo: null },
      ];
      for (const b of bgcRuns) {
        const invitedAt   = ago(b.completedAgo ? b.completedAgo + 5 : 10);
        const completedAt = b.completedAgo ? ago(b.completedAgo) : null;
        await client.query(`
          INSERT INTO background_check_runs (id, org_id, volunteer_id, provider, candidate_id, report_id, status, invited_at, completed_at, metadata)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'{}')
          ON CONFLICT (id) DO NOTHING
        `, [b.id, ORG_ID, b.vol, b.provider, b.candidate, b.report, b.status, invitedAt, completedAt]);
      }

      // Update volunteer checkr status fields
      await client.query(`UPDATE volunteers SET checkr_status='clear',      background_checked_at=$1 WHERE id='demo-vol-02' AND org_id=$2`, [ago(170), ORG_ID]);
      await client.query(`UPDATE volunteers SET checkr_status='clear',      background_checked_at=$1 WHERE id='demo-vol-05' AND org_id=$2`, [ago(340), ORG_ID]);
      await client.query(`UPDATE volunteers SET checkr_status='clear',      background_checked_at=$1 WHERE id='demo-vol-07' AND org_id=$2`, [ago(110), ORG_ID]);
      await client.query(`UPDATE volunteers SET checkr_status='processing'                           WHERE id='demo-vol-12' AND org_id=$1`, [ORG_ID]);
    }

    // ── 19. QR codes ───────────────────────────────────────────────────────────
    if (await tableExists(client, 'qr_campaigns')) {
      await client.query(`
        INSERT INTO qr_campaigns (id, org_id, name, description, color, status, created_at)
        VALUES ('demo-qr-camp-01',$1,'2025 Event Check-In','QR codes for volunteer check-in at all 2025 events','#10b981','active',$2)
        ON CONFLICT (id) DO NOTHING
      `, [ORG_ID, NOW]);

      if (await tableExists(client, 'qr_codes')) {
        const qrCodes = [
          { id: 'demo-qr-01', name: 'Food Bank — General Check-In',  type: 'URL', content: `https://greenwoodcc.org/checkin/food-bank`,      display: 'greenwoodcc.org/checkin/food-bank',    scans: 47 },
          { id: 'demo-qr-02', name: 'Youth Tutoring — Sign-In',       type: 'URL', content: `https://greenwoodcc.org/checkin/tutoring`,        display: 'greenwoodcc.org/checkin/tutoring',      scans: 31 },
          { id: 'demo-qr-03', name: 'Park Cleanup — Attendance',       type: 'URL', content: `https://greenwoodcc.org/checkin/park-cleanup`,    display: 'greenwoodcc.org/checkin/park-cleanup',  scans: 18 },
          { id: 'demo-qr-04', name: 'Volunteer Portal — Signup Link', type: 'URL', content: `https://greenwood.volunteerflow.us`,               display: 'greenwood.volunteerflow.us',            scans: 122 },
        ];
        for (const qr of qrCodes) {
          await client.query(`
            INSERT INTO qr_codes (id, org_id, name, type, content, display_value, fg_color, bg_color, style, size, status, campaign_id, total_scans, created_at)
            VALUES ($1,$2,$3,$4,$5,$6,'#1e3a5f','#ffffff','rounded',256,'active','demo-qr-camp-01',$7,$8)
            ON CONFLICT (id) DO NOTHING
          `, [qr.id, ORG_ID, qr.name, qr.type, qr.content, qr.display, qr.scans, NOW]);
        }
      }
    }

    // ── 20. Incidents ──────────────────────────────────────────────────────────
    if (await tableExists(client, 'incidents')) {
      const incidents = [
        {
          id: 'demo-inc-01', vol: 'demo-vol-03', evt: 'demo-evt-03',
          type: 'injury', severity: 'minor',
          desc: 'Volunteer slipped on wet grass while carrying a trash bag. Minor scrape on left knee. First aid administered on site. No further medical attention required.',
          location: 'Riverside Park — South Trail', witnesses: 'Lisa Park (demo-vol-06)',
          medical: false, reported_by: 'Marcus Lee', follow_up: false, status: 'closed',
          occurred: ago(21),
        },
        {
          id: 'demo-inc-02', vol: 'demo-vol-01', evt: 'demo-evt-01',
          type: 'equipment', severity: 'minor',
          desc: 'Hand truck wheel became detached while moving food boxes. No injuries occurred. Equipment was taken out of service and replaced. Recommend pre-event equipment check.',
          location: 'Greenwood CC — Loading Dock', witnesses: 'Robert Johnson (demo-vol-05)',
          medical: false, reported_by: 'Sarah Mitchell', follow_up: true,
          followUpNotes: 'All hand trucks inspected and serviced on 2025-03-10. Pre-event checklist updated.', status: 'resolved',
          occurred: ago(35),
        },
        {
          id: 'demo-inc-03', vol: 'demo-vol-08', evt: 'demo-evt-04',
          type: 'medical', severity: 'moderate',
          desc: 'A community member at the health fair experienced a hypoglycaemic episode. Jennifer Adams (RN) responded immediately, administered glucose tablets, and monitored the guest until recovered. EMS was not required.',
          location: 'Greenwood High School Gymnasium — Booth 4', witnesses: 'Sophie Kim (demo-vol-10)',
          medical: true, reported_by: 'Jennifer Adams', follow_up: false, status: 'closed',
          occurred: ago(3),
        },
      ];
      for (const inc of incidents) {
        await client.query(`
          INSERT INTO incidents (id, org_id, volunteer_id, event_id, type, description, severity, occurred_at, location, witnesses, medical_attention, reported_by, follow_up_required, follow_up_notes, status, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16)
          ON CONFLICT (id) DO NOTHING
        `, [
          inc.id, ORG_ID, inc.vol, inc.evt, inc.type, inc.desc, inc.severity,
          inc.occurred, inc.location, inc.witnesses, inc.medical, inc.reported_by,
          inc.follow_up, inc.followUpNotes || '', inc.status, NOW,
        ]);
      }
    }

    // ── 21. Surveys ────────────────────────────────────────────────────────────
    if (await tableExists(client, 'surveys')) {
      const surveys = [
        {
          id: 'demo-survey-01', title: 'Post-Event Volunteer Feedback',
          desc: 'A short survey to help us improve volunteer events. Takes 2 minutes.',
          event: null, status: 'active',
          questions: [
            { id: 'q1', type: 'rating', text: 'How would you rate your overall experience?', required: true },
            { id: 'q2', type: 'multiple_choice', text: 'What was the best part of this event?', required: false, options: ['Organisation & logistics', 'Connecting with the community', 'Working with the team', 'The cause itself'] },
            { id: 'q3', type: 'text', text: 'Any suggestions for future events?', required: false },
            { id: 'q4', type: 'yes_no', text: 'Would you volunteer with us again?', required: true },
          ],
        },
        {
          id: 'demo-survey-02', title: 'Volunteer Satisfaction Survey 2025',
          desc: 'Our annual survey to understand how we can better support our volunteers.',
          event: null, status: 'active',
          questions: [
            { id: 'q1', type: 'rating', text: 'How satisfied are you as a Greenwood volunteer?', required: true },
            { id: 'q2', type: 'rating', text: 'How well do you feel informed about upcoming events and changes?', required: true },
            { id: 'q3', type: 'multiple_choice', text: 'How did you hear about Greenwood Community Center?', required: false, options: ['Friend or family', 'Social media', 'Community board', 'Employer program', 'Other'] },
            { id: 'q4', type: 'text', text: 'What would make your volunteer experience even better?', required: false },
          ],
        },
      ];
      for (const s of surveys) {
        await client.query(`
          INSERT INTO surveys (id, org_id, title, description, event_id, status, questions, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)
          ON CONFLICT (id) DO NOTHING
        `, [s.id, ORG_ID, s.title, s.desc, s.event, s.status, jsn(s.questions), NOW]);
      }

      if (await tableExists(client, 'survey_responses')) {
        const responses = [
          { id: 'demo-resp-01', survey: 'demo-survey-01', vol: 'demo-vol-01', answers: { q1: 5, q2: 'Connecting with the community', q3: 'More water stations would be great!', q4: 'yes' } },
          { id: 'demo-resp-02', survey: 'demo-survey-01', vol: 'demo-vol-05', answers: { q1: 4, q2: 'The cause itself', q3: '', q4: 'yes' } },
          { id: 'demo-resp-03', survey: 'demo-survey-01', vol: 'demo-vol-02', answers: { q1: 5, q2: 'Working with the team', q3: 'Perhaps a brief debrief at the end?', q4: 'yes' } },
          { id: 'demo-resp-04', survey: 'demo-survey-02', vol: 'demo-vol-07', answers: { q1: 4, q2: 3, q3: 'Friend or family', q4: 'Better communication about last-minute changes.' } },
          { id: 'demo-resp-05', survey: 'demo-survey-02', vol: 'demo-vol-08', answers: { q1: 5, q2: 4, q3: 'Social media', q4: '' } },
          { id: 'demo-resp-06', survey: 'demo-survey-02', vol: 'demo-vol-06', answers: { q1: 5, q2: 5, q3: 'Social media', q4: 'A volunteer social event would be fun!' } },
        ];
        for (const r of responses) {
          await client.query(`
            INSERT INTO survey_responses (id, org_id, survey_id, volunteer_id, answers, submitted_at)
            VALUES ($1,$2,$3,$4,$5,$6)
            ON CONFLICT (id) DO NOTHING
          `, [r.id, ORG_ID, r.survey, r.vol, jsn(r.answers), NOW]);
        }
      }
    }

    // ── 22. Shift swap requests ────────────────────────────────────────────────
    if (await tableExists(client, 'shift_swap_requests')) {
      // demo-app-11: vol-07 is on shift-06a. They want to swap with vol-03 (also shift-06a)
      // Use a different event/shift: vol-07 wants to swap their shift-06a slot
      const swaps = [
        {
          id: 'demo-swap-01', evt: 'demo-evt-06', shift: 'shift-06a',
          requester: 'demo-vol-07', requesterApp: 'demo-app-11',
          acceptor: null, reason: 'I have a family commitment that morning. Happy to take a different shift instead.',
          status: 'open',
        },
        {
          id: 'demo-swap-02', evt: 'demo-evt-06', shift: 'shift-06b',
          requester: 'demo-vol-01', requesterApp: 'demo-app-13',
          acceptor: 'demo-vol-09', reason: 'Work schedule conflict — Kevin kindly offered to take over.',
          status: 'approved',
        },
      ];
      for (const s of swaps) {
        await client.query(`
          INSERT INTO shift_swap_requests (id, org_id, event_id, requester_id, requester_app_id, shift_id, acceptor_id, reason, status, created_at, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
          ON CONFLICT (id) DO NOTHING
        `, [s.id, ORG_ID, s.evt, s.requester, s.requesterApp, s.shift, s.acceptor, s.reason, s.status, NOW]);
      }
    }

    // ── 23. Milestones ─────────────────────────────────────────────────────────
    if (await tableExists(client, 'milestones')) {
      const milestones = [
        { id: 'demo-ms-01', vol: 'demo-vol-01', type: 'hours', value: 100 },
        { id: 'demo-ms-02', vol: 'demo-vol-01', type: 'hours', value: 10 },
        { id: 'demo-ms-03', vol: 'demo-vol-01', type: 'hours', value: 25 },
        { id: 'demo-ms-04', vol: 'demo-vol-01', type: 'hours', value: 50 },
        { id: 'demo-ms-05', vol: 'demo-vol-05', type: 'hours', value: 10 },
        { id: 'demo-ms-06', vol: 'demo-vol-05', type: 'hours', value: 25 },
        { id: 'demo-ms-07', vol: 'demo-vol-05', type: 'hours', value: 50 },
        { id: 'demo-ms-08', vol: 'demo-vol-05', type: 'hours', value: 100 },
        { id: 'demo-ms-09', vol: 'demo-vol-05', type: 'hours', value: 250 },
        { id: 'demo-ms-10', vol: 'demo-vol-02', type: 'hours', value: 10 },
        { id: 'demo-ms-11', vol: 'demo-vol-02', type: 'hours', value: 25 },
        { id: 'demo-ms-12', vol: 'demo-vol-02', type: 'hours', value: 50 },
        { id: 'demo-ms-13', vol: 'demo-vol-07', type: 'hours', value: 10 },
        { id: 'demo-ms-14', vol: 'demo-vol-07', type: 'hours', value: 25 },
        { id: 'demo-ms-15', vol: 'demo-vol-07', type: 'hours', value: 50 },
        { id: 'demo-ms-16', vol: 'demo-vol-10', type: 'hours', value: 10 },
        { id: 'demo-ms-17', vol: 'demo-vol-10', type: 'hours', value: 25 },
        { id: 'demo-ms-18', vol: 'demo-vol-10', type: 'hours', value: 50 },
      ];
      for (const m of milestones) {
        await client.query(`
          INSERT INTO milestones (id, org_id, volunteer_id, type, value, achieved_at)
          VALUES ($1,$2,$3,$4,$5,NOW())
          ON CONFLICT (org_id, volunteer_id, type, value) DO NOTHING
        `, [m.id, ORG_ID, m.vol, m.type, m.value]);
      }
    }

    // ── 24. Support tickets ────────────────────────────────────────────────────
    if (await tableExists(client, 'support_tickets')) {
      const tickets = [
        {
          id: 'demo-ticket-01', subject: 'How do I export our volunteer hour data?',
          desc: 'We need to export a report of all volunteer hours logged in the past 12 months for our annual grant application. Is there a way to download this as a spreadsheet?',
          status: 'resolved', priority: 'normal', category: 'technical',
          resolvedAt: ago(5),
        },
        {
          id: 'demo-ticket-02', subject: 'Request: SMS reminder feature for events',
          desc: 'Our volunteers often miss email reminders. Would it be possible to add SMS reminders for upcoming shifts? We\'d be happy to pay for a messaging add-on if needed.',
          status: 'open', priority: 'low', category: 'feature_request',
          resolvedAt: null,
        },
      ];
      for (const t of tickets) {
        await client.query(`
          INSERT INTO support_tickets (id, org_id, created_by, subject, description, status, priority, category, resolved_at, created_at, updated_at)
          VALUES ($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$9)
          ON CONFLICT (id) DO NOTHING
        `, [t.id, ORG_ID, t.subject, t.desc, t.status, t.priority, t.category, t.resolvedAt, NOW]);
      }

      if (await tableExists(client, 'ticket_messages')) {
        const ticketMsgs = [
          { id: 'demo-tkmsg-01', ticket: 'demo-ticket-01', sender: ORG_ID, senderType: 'org', name: 'Sarah Mitchell', msg: 'Hi, I need to export our volunteer hours for a grant report. Any help would be appreciated!', internal: false },
          { id: 'demo-tkmsg-02', ticket: 'demo-ticket-02', sender: ORG_ID, senderType: 'org', name: 'Sarah Mitchell', msg: 'SMS reminders would really help with attendance. We currently have about 15% no-show rate on email-only reminders.', internal: false },
        ];
        for (const m of ticketMsgs) {
          await client.query(`
            INSERT INTO ticket_messages (id, ticket_id, sender_id, sender_type, sender_name, message, is_internal, created_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            ON CONFLICT (id) DO NOTHING
          `, [m.id, m.ticket, m.sender, m.senderType, m.name, m.msg, m.internal, NOW]);
        }
      }
    }

    // ── 25. Audit logs ─────────────────────────────────────────────────────────
    if (await tableExists(client, 'audit_logs')) {
      const auditEntries = [
        { id: 'demo-audit-01', cat: 'volunteers',    verb: 'created',  resource: 'Grace Okonkwo',          detail: 'New volunteer Grace Okonkwo added to the system.',                                              ip: '192.168.1.10', ago_d: 30 },
        { id: 'demo-audit-02', cat: 'applications',  verb: 'approved', resource: 'Grace Okonkwo → Youth Tutoring', detail: 'Application approved and volunteer confirmed for Youth After-School Tutoring.',          ip: '192.168.1.10', ago_d: 29 },
        { id: 'demo-audit-03', cat: 'hours',         verb: 'created',  resource: 'Robert Johnson',          detail: 'Logged 3 hours for Senior Companion Visits on ' + d(-7) + '.',                                 ip: '192.168.1.10', ago_d: 7 },
        { id: 'demo-audit-04', cat: 'hours',         verb: 'created',  resource: 'James Carter',            detail: 'Logged 2 hours for Senior Companion Visits on ' + d(-7) + '.',                                 ip: '192.168.1.10', ago_d: 7 },
        { id: 'demo-audit-05', cat: 'events',        verb: 'created',  resource: 'Youth Sports Day',        detail: 'New event "Youth Sports Day" created with 3 volunteer shifts.',                                  ip: '192.168.1.10', ago_d: 5 },
        { id: 'demo-audit-06', cat: 'messages',      verb: 'sent',     resource: 'New Opportunity Blast',   detail: 'Email blast sent to 10 active volunteers about Youth Sports Day sign-up.',                       ip: '192.168.1.10', ago_d: 3 },
        { id: 'demo-audit-07', cat: 'volunteers',    verb: 'updated',  resource: 'Emily Thompson',          detail: 'Volunteer status updated from PENDING to ACTIVE after orientation completion.',                   ip: '192.168.1.11', ago_d: 14 },
        { id: 'demo-audit-08', cat: 'badges',        verb: 'issued',   resource: 'Robert Johnson',          detail: 'Community Champion badge issued by Sarah Mitchell.',                                             ip: '192.168.1.10', ago_d: 10 },
        { id: 'demo-audit-09', cat: 'incidents',     verb: 'created',  resource: 'Incident #demo-inc-01',   detail: 'Minor injury incident logged for David Chen at Riverside Park Cleanup.',                         ip: '192.168.1.11', ago_d: 21 },
        { id: 'demo-audit-10', cat: 'incidents',     verb: 'resolved', resource: 'Incident #demo-inc-02',   detail: 'Equipment incident resolved. All hand trucks inspected and serviced.',                           ip: '192.168.1.10', ago_d: 30 },
        { id: 'demo-audit-11', cat: 'settings',      verb: 'updated',  resource: 'Org Settings',            detail: 'Updated email notification preferences and portal welcome message.',                              ip: '192.168.1.10', ago_d: 60 },
        { id: 'demo-audit-12', cat: 'training',      verb: 'assigned', resource: 'Emily Thompson',          detail: '2 training courses assigned: Safety & Emergency Procedures, Food Handler Safety.',               ip: '192.168.1.10', ago_d: 14 },
        { id: 'demo-audit-13', cat: 'waivers',       verb: 'signed',   resource: 'Grace Okonkwo',           detail: 'Volunteer signed General Volunteer Waiver v1.',                                                  ip: '10.0.0.45',    ago_d: 29 },
        { id: 'demo-audit-14', cat: 'volunteers',    verb: 'deleted',  resource: 'Tyler Brooks',            detail: 'Volunteer Tyler Brooks set to INACTIVE (requested removal from active roster).',                 ip: '192.168.1.10', ago_d: 15 },
        { id: 'demo-audit-15', cat: 'automations',   verb: 'created',  resource: 'No-Show Follow-Up',       detail: 'New automation workflow "No-Show Follow-Up" created and enabled.',                               ip: '192.168.1.10', ago_d: 45 },
        { id: 'demo-audit-16', cat: 'applications',  verb: 'rejected', resource: 'Applicant',               detail: 'Application for Youth Tutoring rejected — background check not completed.',                      ip: '192.168.1.11', ago_d: 20 },
        { id: 'demo-audit-17', cat: 'certifications',verb: 'created',  resource: 'Sophie Kim',              detail: 'CPR/First Aid certification added. Issued by AHA. Expires ' + d(690) + '.',                      ip: '192.168.1.10', ago_d: 40 },
        { id: 'demo-audit-18', cat: 'qr',            verb: 'created',  resource: 'Volunteer Portal QR',    detail: 'New QR code "Volunteer Portal — Signup Link" created.',                                           ip: '192.168.1.10', ago_d: 90 },
        { id: 'demo-audit-19', cat: 'hours',         verb: 'approved', resource: 'Pending Hours Batch',     detail: '6 pending hours entries approved for the Winter Clothing Distribution event.',                    ip: '192.168.1.10', ago_d: 28 },
        { id: 'demo-audit-20', cat: 'team',          verb: 'invited',  resource: 'Marcus Lee',              detail: 'Team member Marcus Lee invited as Volunteer Coordinator (Member role).',                          ip: '192.168.1.10', ago_d: 120 },
      ];
      for (const a of auditEntries) {
        await client.query(`
          INSERT INTO audit_logs (id, org_id, timestamp, user_id, user_name, user_role, category, verb, resource, detail, ip)
          VALUES ($1,$2,$3,$4,'Sarah Mitchell','admin',$5,$6,$7,$8,$9)
          ON CONFLICT (id) DO NOTHING
        `, [a.id, ORG_ID, ago(a.ago_d), ORG_ID, a.cat, a.verb, a.resource, a.detail, a.ip]);
      }
    }

    // ── 26. AI usage log ───────────────────────────────────────────────────────
    if (await tableExists(client, 'ai_usage_log')) {
      const aiEntries = [
        { feature: 'message_draft',        model: 'claude-sonnet-4-6', prompt: 420, completion: 310, cost: 0.000382, ago_d: 3 },
        { feature: 'message_draft',        model: 'claude-sonnet-4-6', prompt: 380, completion: 290, cost: 0.000346, ago_d: 7 },
        { feature: 'volunteer_match',      model: 'claude-haiku-4-5',  prompt: 210, completion: 180, cost: 0.000098, ago_d: 5 },
        { feature: 'grant_report_summary', model: 'claude-sonnet-4-6', prompt: 890, completion: 640, cost: 0.000895, ago_d: 14 },
        { feature: 'message_draft',        model: 'claude-sonnet-4-6', prompt: 450, completion: 330, cost: 0.000412, ago_d: 21 },
      ];
      for (let i = 0; i < aiEntries.length; i++) {
        const e = aiEntries[i];
        await client.query(`
          INSERT INTO ai_usage_log (id, org_id, user_id, feature, model, prompt_tokens, completion_tokens, cost_usd, created_at)
          VALUES ($1,$2,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (id) DO NOTHING
        `, [`demo-ai-${String(i+1).padStart(2,'0')}`, ORG_ID, e.feature, e.model, e.prompt, e.completion, e.cost, ago(e.ago_d)]);
      }
    }

    await client.query('COMMIT');

    console.log('');
    console.log('✓ Demo org seeded successfully!');
    console.log('');
    console.log('  Org:      Greenwood Community Center');
    console.log(`  Login:    ${EMAIL}`);
    console.log(`  Password: ${PASSWORD}`);
    console.log('  Plan:     Impact (Enterprise)');
    console.log('');
    console.log('  Volunteers:     12  (10 active, 1 pending, 1 inactive)');
    console.log('  Events:          8  (6 upcoming/published, 1 draft, 1 past)');
    console.log('  Applications:   18  (shift-based scheduling on event-06)');
    console.log('  Hours log:      30  entries across 8+ months');
    console.log('  Programs:        5  (Food, Youth, Senior, Health, Environmental)');
    console.log('  Badges:          5  types, 10 issued');
    console.log('  Training:        4  courses, 14 completions, 5 assignments');
    console.log('  Certifications:  4  types, 10 issued');
    console.log('  Waivers:         3  templates, 11 signatures');
    console.log('  Files:           3  folders, 10 files');
    console.log('  Messages:        6  sent, 1 scheduled');
    console.log('  Announcements:   3');
    console.log('  Automations:     4  workflows, 6 run logs');
    console.log('  People:          5  members, 3 employees, 2 groups (6 group members)');
    console.log('  Background chks: 4  (3 clear, 1 processing)');
    console.log('  QR codes:        4  codes (1 campaign)');
    console.log('  Incidents:       3  (2 closed, 1 resolved)');
    console.log('  Surveys:         2  active, 6 responses');
    console.log('  Swap requests:   2  (1 open, 1 approved)');
    console.log('  Milestones:     18  volunteer milestone records');
    console.log('  Support tickets: 2  (1 resolved, 1 open)');
    console.log('  Audit logs:     20  entries');
    console.log('  AI usage:        5  log entries');
    console.log('');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
