"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import type { Details } from "@/lib/messenger-extract";
import { requestJson } from "@/lib/request";
import { LoadingState } from "./loading-feedback";

type Channel = "gmail" | "facebook";
type Draft = {
  id: string;
  channel: Channel;
  stage: string;
  details: Details;
  hasCv: boolean;
  updatedAt: string;
};
type Inquiry = {
  id: string;
  channel: Channel;
  sender: string;
  profile?: { name?: string; photo?: string };
  subject: string;
  message: string;
  receivedAt: string;
  seenAt: string | null;
  reviewedAt: string | null;
};
type Recruitment = {
  drafts: Draft[];
  inquiries: Inquiry[];
  moreDrafts: boolean;
  moreInquiries: boolean;
};
const channelNames = { gmail: "Gmail", facebook: "Facebook" };
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

function Pagination({
  page,
  more,
  change,
  label,
}: {
  page: number;
  more: boolean;
  change: (page: number) => void;
  label: string;
}) {
  if (!page && !more) return null;
  return (
    <Stack direction="row" spacing={1}>
      <Button
        aria-label={"Previous " + label}
        disabled={!page}
        onClick={() => change(page - 1)}
      >
        Previous
      </Button>
      <Button
        aria-label={"Next " + label}
        disabled={!more}
        onClick={() => change(page + 1)}
      >
        Next
      </Button>
    </Stack>
  );
}

export default function RecruitsPage({ live }: { live: boolean }) {
  const [draftPage, setDraftPage] = useState(0);
  const [inquiryPage, setInquiryPage] = useState(0);
  const [revision, refresh] = useState(0);
  const [records, setRecords] = useState<Recruitment>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");

  useEffect(() => {
    if (!live) return;
    let current = true;
    const query = new URLSearchParams({
      draftPage: String(draftPage),
      inquiryPage: String(inquiryPage),
    });
    void requestJson<Recruitment>("/api/recruits?" + query).then(
      (result) => {
        if (current) setRecords(result);
      },
      (reason: Error) => {
        if (current) setError(reason.message);
      },
    );
    return () => {
      current = false;
    };
  }, [live, draftPage, inquiryPage, revision]);

  useEffect(() => {
    if (!live || inquiryPage !== 0) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh((n) => n + 1);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [live, inquiryPage]);

  async function update(id: string, action: "seen" | "reviewed") {
    setPending(id);
    setError("");
    try {
      await requestJson("/api/recruits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      refresh((n) => n + 1);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setPending("");
    }
  }

  return (
    <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <Stack spacing={3} sx={{ maxWidth: 900, pb: 3 }}>
        <Stack
          direction="row"
          sx={{ justifyContent: "space-between", alignItems: "center" }}
        >
          <Typography component="h2" variant="h2">
            Recruits
          </Typography>
          {live && (
            <Button
              onClick={() => {
                setError("");
                refresh((n) => n + 1);
              }}
            >
              Refresh
            </Button>
          )}
        </Stack>
        {!live && (
          <Alert severity="info">
            Connect the live database to view recruit intake and advisor
            inquiries.
          </Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {live && !records && !error && (
          <LoadingState label="Loading recruits…" />
        )}
        {records && (
          <>
            <Stack
              component="section"
              spacing={2}
              aria-labelledby="recruit-inquiries"
            >
              <Typography id="recruit-inquiries" component="h3" variant="h6">
                Advisor inquiries
              </Typography>
              {!records.inquiries.length && (
                <Typography color="text.secondary">
                  No advisor inquiries on this page.
                </Typography>
              )}
              {records.inquiries.map((inquiry) => (
                <Paper key={inquiry.id} variant="outlined" sx={{ p: 2 }}>
                  <Stack spacing={1.5}>
                    {inquiry.channel === "facebook" && (
                      <Stack
                        direction="row"
                        spacing={1.5}
                        sx={{ alignItems: "center" }}
                      >
                        <Avatar
                          src={inquiry.profile?.photo}
                          alt={inquiry.profile?.name ?? "Facebook user"}
                          slotProps={{ img: { referrerPolicy: "no-referrer" } }}
                        >
                          {inquiry.profile?.name?.[0]?.toUpperCase()}
                        </Avatar>
                        <Typography
                          sx={{ fontWeight: 600, overflowWrap: "anywhere" }}
                        >
                          {inquiry.profile?.name ||
                            "Facebook user " + inquiry.sender}
                        </Typography>
                      </Stack>
                    )}
                    <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
                      <Chip
                        size="small"
                        label={
                          inquiry.reviewedAt ? "Reviewed" : "Waiting for review"
                        }
                        color={inquiry.reviewedAt ? "default" : "warning"}
                      />
                      <Chip
                        size="small"
                        variant="outlined"
                        label={inquiry.seenAt ? "Seen" : "New"}
                      />
                    </Stack>
                    <Typography
                      variant="subtitle1"
                      sx={{ overflowWrap: "anywhere" }}
                    >
                      {inquiry.subject || "General inquiry"}
                    </Typography>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ overflowWrap: "anywhere" }}
                    >
                      {channelNames[inquiry.channel]} ·{" "}
                      {inquiry.channel === "gmail" &&
                        inquiry.sender + " \u00b7 "}
                      {dateFormat.format(new Date(inquiry.receivedAt))}
                    </Typography>
                    <Typography
                      sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                    >
                      {inquiry.message}
                    </Typography>
                    {!inquiry.reviewedAt && (
                      <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
                        {!inquiry.seenAt && (
                          <Button
                            variant="outlined"
                            disabled={!!pending}
                            onClick={() => void update(inquiry.id, "seen")}
                          >
                            Mark as seen
                          </Button>
                        )}
                        <Button
                          variant="outlined"
                          disabled={!!pending}
                          onClick={() => void update(inquiry.id, "reviewed")}
                        >
                          Mark as reviewed
                        </Button>
                      </Stack>
                    )}
                  </Stack>
                </Paper>
              ))}
              <Pagination
                page={inquiryPage}
                more={records.moreInquiries}
                change={setInquiryPage}
                label="inquiries"
              />
            </Stack>
            <Stack
              component="section"
              spacing={2}
              aria-labelledby="recruit-drafts"
            >
              <Typography id="recruit-drafts" component="h3" variant="h6">
                Applications in progress
              </Typography>
              {!records.drafts.length && (
                <Typography color="text.secondary">
                  No applications in progress on this page.
                </Typography>
              )}
              {records.drafts.map(
                ({ id, channel, details, stage, hasCv, updatedAt }) => {
                  const name = [details.firstName, details.lastName]
                    .filter(Boolean)
                    .join(" ");
                  const fields = [
                    ["Birth date", details.birthDate],
                    ["Age", details.age],
                    ["City of residence", details.residence],
                    ["Work location", details.employment],
                    ["Course", details.degree],
                    ["Mobile number", details.phone],
                    ["Email", details.email],
                  ].filter(([, value]) => value);
                  return (
                    <Paper key={id} variant="outlined" sx={{ p: 2 }}>
                      <Stack spacing={1}>
                        <Typography variant="subtitle1">
                          {name || "Name pending"}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {channelNames[channel]} ·{" "}
                          {stage === "review"
                            ? "Pending submission"
                            : stage === "paused"
                              ? "Paused"
                              : "Incomplete"}{" "}
                          · {dateFormat.format(new Date(updatedAt))}
                        </Typography>
                        <Box
                          component="dl"
                          sx={{
                            m: 0,
                            display: "grid",
                            gridTemplateColumns: "max-content minmax(0, 1fr)",
                            gap: "4px 12px",
                            overflowWrap: "anywhere",
                            "& dd": { m: 0 },
                          }}
                        >
                          {fields.map(([label, value]) => (
                            <Box key={label} sx={{ display: "contents" }}>
                              <Typography component="dt" variant="body2">
                                {label}
                              </Typography>
                              <Typography component="dd" variant="body2">
                                {value}
                              </Typography>
                            </Box>
                          ))}
                        </Box>
                        {hasCv && (
                          <Typography variant="body2">CV attached</Typography>
                        )}
                      </Stack>
                    </Paper>
                  );
                },
              )}
              <Pagination
                page={draftPage}
                more={records.moreDrafts}
                change={setDraftPage}
                label="applications"
              />
            </Stack>
          </>
        )}
      </Stack>
    </Box>
  );
}
