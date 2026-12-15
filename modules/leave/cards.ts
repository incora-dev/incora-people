import type { LeaveForecast } from "@/modules/leave/forecast";
import type {
  EmployeeLeaveProfile,
  ProfileLeaveType,
} from "@/modules/leave/profile";

/** Leave types shown as balance cards, in display order. */
const CARD_TYPE_CODES = ["vacation", "sick", "unpaid"] as const;

export type LeaveCard = {
  type: ProfileLeaveType;
  /** Days available, or days used for unpaid leave, in the current year. */
  value: number;
  forecast: LeaveForecast | null;
};

/** The balance cards (vacation, sick, unpaid) in display order. */
export function leaveCards(profile: EmployeeLeaveProfile): LeaveCard[] {
  return CARD_TYPE_CODES.flatMap((code) => {
    const type = profile.types.find((item) => item.code === code);
    if (!type) return [];
    const balance = profile.balances.find(
      (item) =>
        item.leaveTypeId === type.id && item.year === profile.currentYear,
    );
    const value =
      code === "unpaid"
        ? (profile.history[`${profile.currentYear}:${type.id}`]?.totalUsed ?? 0)
        : balance
          ? balance.allowance + balance.adjustment - balance.used
          : 0;
    return [{ type, value, forecast: profile.forecasts[type.id] ?? null }];
  });
}
