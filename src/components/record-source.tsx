"use client";
import { useState, useEffect } from "react";
import { Avatar, Box, MenuItem, TextField } from "@mui/material";
import { BookUser, Footprints, Globe, Users } from "lucide-react";
import { requestJson } from "@/lib/request";
import { origins, type Origin, type Account } from "@/lib/dashboard";
import { manualSources } from "@/lib/record-source";
import { useContacts } from "./contacts";
export function useSourceAccounts(pages: boolean, mail: boolean) {
  const { data: accounts } = useContacts<Partial<Record<Origin, Account>>>(
    pages ? "view=avatars" : null,
  );
  const [gmail, setGmail] = useState<Account>();
  useEffect(() => {
    if (!mail) return;
    let active = true;
    void requestJson<Account>("/api/recruits?view=mailbox").then(
      (a) => {
        if (active) setGmail(a);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [mail]);

  return { ...accounts, gmail };
}
export function useRecordAccounts(rows: { source?: Origin }[]) {
  return useSourceAccounts(
    rows.some((r) => r.source === "hire" || r.source === "inquire"),
    rows.some((r) => r.source === "gmail"),
  );
}
export const sourceIcons = {
  directory: BookUser,
  website: Globe,
  referral: Users,
  walkin: Footprints,
};
export function RecordSource({
  value = "directory",
  accounts,
}: {
  value?: Origin;
  accounts: Partial<Record<Origin, Account>>;
}) {
  const Icon = sourceIcons[value as keyof typeof sourceIcons];
  const label = origins[value];
  const short =
    value === "hire"
      ? "FB Hire"
      : value === "inquire"
        ? "FB Inquire"
        : value === "facebook"
          ? "Facebook"
          : label;
  return (
    <Box
      title={label}
      sx={{ display: "flex", alignItems: "center", gap: 0.75, fontSize: 14 }}
    >
      {Icon ? (
        <Icon size={18} color="#506077" />
      ) : (
        <Avatar
          src={accounts[value]?.photo}
          alt=""
          slotProps={{ img: { referrerPolicy: "no-referrer" } }}
          sx={{
            width: 23,
            height: 23,
            fontSize: 12,
            color: "#245797",
            bgcolor: "#e6eef9",
          }}
        >
          {short[0]}
        </Avatar>
      )}
      {short}
    </Box>
  );
}
export function SourceField({
  value = "directory",
  onChange,
  disabled,
}: {
  value?: Origin;
  onChange?: (value: Origin) => void;
  disabled: boolean;
}) {
  return onChange ? (
    <TextField
      select
      label="Source"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as Origin)}
    >
      {manualSources.map((s) => (
        <MenuItem key={s} value={s}>
          {origins[s]}
        </MenuItem>
      ))}
    </TextField>
  ) : (
    <Box>
      <Box sx={{ color: "text.secondary", mb: 0.75 }}>Source</Box>
      {origins[value]}
    </Box>
  );
}
