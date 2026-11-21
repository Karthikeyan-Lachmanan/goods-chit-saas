import type { Dict } from './en';
import { admin } from './ta/admin';
import { auth, portal } from './ta/auth';
import { common } from './ta/common';
import { customers, dashboard, enroll, members, payments, settings, share, shell, subs, team } from './ta/console';
import { builder, planActions, planDetail, plans } from './ta/console-plans';
import { join, member, plan, site, tc } from './ta/public';

/** Tamil dictionary. Typed against English, so a missing translation fails the build. */
export const ta: Dict = {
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
