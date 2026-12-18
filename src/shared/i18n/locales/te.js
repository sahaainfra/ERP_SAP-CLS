// తెలుగు పాఠం (part 166.3, FR-07). The same namespaces and keys as en.js for what site teams use on a phone: the shell, the shared states, the
// field pages (Field Home, Scan, device settings), the number and time format, the messages sent to a person, and the daily progress report entry.
// A key missing here shows the English text and is listed in the missing-key report (Administration › Translations), never an empty label.
// Words site teams say in English (DPR, GRN, QR, OTP, WA) stay in English.
// PACK-59: one file per area (./te/<area>.js) as for Hindi and English; the screens fetch the areas in parallel (src/client/platform/i18n),
// this file joins them for the server and the tests. Add a new area's file here and in no other place.
import ps from "./te/ps.js";
import pr from "./te/pr.js";
import st from "./te/st.js";
import iam from "./te/iam.js";
import fa from "./te/fa.js";
import pc from "./te/pc.js";
import ic from "./te/ic.js";
import fc from "./te/fc.js";
import cf from "./te/cf.js";
import pa from "./te/pa.js";
import gst from "./te/gst.js";
import pl from "./te/pl.js";
import fin from "./te/fin.js";
import hr from "./te/hr.js";
import inv from "./te/inv.js";
import bud from "./te/bud.js";
import core from "./te/core.js";
import msg from "./te/msg.js";
import pol from "./te/pol.js";
import common from "./te/common.js";
import shell from "./te/shell.js";
import palette from "./te/palette.js";
import field from "./te/field.js";
import format from "./te/format.js";
import notify from "./te/notify.js";
import site from "./te/site.js";
import wr from "./te/wr.js";
import cash from "./te/cash.js";
import pp from "./te/pp.js";
import ct from "./te/ct.js";
import mr from "./te/mr.js";
import ex from "./te/ex.js";
import mc from "./te/mc.js";
import why from "./te/why.js";
import lk from "./te/lk.js";
import rd from "./te/rd.js";
import scn from "./te/scn.js";
import ai from "./te/ai.js";
import aa from "./te/aa.js";
import af from "./te/af.js";
import di from "./te/di.js";
import cv from "./te/cv.js";
import adm from "./te/adm.js";
import con from "./te/con.js";
import dev from "./te/dev.js";
import bk from "./te/bk.js";
import mig from "./te/mig.js";
import bkp from "./te/bkp.js";
import arc from "./te/arc.js";
import hd from "./te/hd.js";
import tst from "./te/tst.js";
import close from "./te/close.js";
import proj from "./te/proj.js";
import bill from "./te/bill.js";
import est from "./te/est.js";
import hse from "./te/hse.js";
import engg from "./te/engg.js";
import qa from "./te/qa.js";
import rmc from "./te/rmc.js";
import plant from "./te/plant.js";
import plan from "./te/plan.js";
import plat from "./te/plat.js";
import ess from './te/ess.js';
import trn from './te/trn.js';
import prf from './te/prf.js';
import exp from './te/exp.js';
import sep from './te/sep.js';
import bd from './te/bd.js';

import eng from "./te/eng.js";
import uix from "./te/uix.js";

export default {
  st,
  pr,
  ps,
  iam,
  eng,
  uix,
  fa,
  pc,
  ic,
  fc,
  cf,
  pa,
  gst,
  pl,
  fin,
  inv,
  bud,
  core,
  msg,
  pol,
  hr,
  common,
  shell,
  palette,
  field,
  format,
  notify,
  site,
  wr,
  cash,
  pp,
  ct,
  mr,
  ex,
  mc,
  why,
  lk,
  rd,
  scn,
  ai,
  aa,
  af,
  di,
  cv,
  adm,
  con,
  dev,
  bk,
  mig,
  bkp,
  arc,
  hd,
  tst,
  close,
  proj,
  bill,
  est,
  hse,
  engg,
  qa,
  rmc,
  plant,
  plan,
  plat,
  ess,
  trn,
  prf,
  exp,
  sep,
  bd,
};
