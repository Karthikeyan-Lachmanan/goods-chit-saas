import { admin } from './en/admin';
import { auth, portal } from './en/auth';
import { common } from './en/common';
import { customers, dashboard, enroll, members, payments, settings, share, shell, subs, team } from './en/console';
import { builder, planActions, planDetail, plans } from './en/console-plans';
import { join, member, plan, site, tc } from './en/public';

/** English dictionary (source of truth). Every other language must match its shape exactly. */
export const en = {
  common,
  site,
  plan,
  tc,
  join,
  member,
  builder,
  plans,
  planDetail,
  planActions,
  shell,
  dashboard,
  customers,
  subs,
  enroll,
  share,
  settings,
  team,
  payments,
  members,
  auth,
  portal,
  admin,
};

export type Dict = typeof en;
