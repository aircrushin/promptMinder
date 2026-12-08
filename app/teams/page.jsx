'use client';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTeam } from '@/contexts/team-context';
import { useUser } from '@clerk/nextjs';
import { useLanguage } from '@/contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Plus, Shield, Users, UserMinus, UserPlus, ArrowRightLeft, Trash2, Mail } from 'lucide-react';

export default function TeamsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { user } = useUser();
  const { t } = useLanguage();
  const tp = t.teamsPage;
  const ROLE_LABELS = { owner: tp.ownerRole, admin: tp.admin, member: tp.member };

  const { teams, activeTeam, activeTeamId, activeMembership, selectTeam, refresh, acceptInvite, leaveTeam, deleteTeam, loading: teamLoading } = useTeam();
  const [teamDetails, setTeamDetails] = useState(null);
  const [membersLoading, setMembersLoading] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'member' });
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', description: '' });
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveLoading, setLeaveLoading] = useState(false);
  const [approvalEnabled, setApprovalEnabled] = useState(false);
  const [approvalSaving, setApprovalSaving] = useState(false);

  const isManager = activeMembership && (activeMembership.role === 'admin' || activeMembership.role === 'owner');
  const isOwner = activeMembership?.role === 'owner';
  const isPersonalTeam = activeTeam?.is_personal;
  const ownedLimitReached = teams.filter((m) => m.role === 'owner').length >= 2;

  useEffect(() => {
    if (!teamLoading && !activeTeamId && teams.length > 0) {
      const first = teams.find((m) => m.status === 'active') || teams[0];
      selectTeam(first.team.id);
    }
  }, [teamLoading, activeTeamId, teams, selectTeam]);

  const loadTeam = useCallback(async (teamId) => {
    if (!teamId) { setTeamDetails(null); return; }
    setMembersLoading(true);
    try {
      const [res, wfRes] = await Promise.all([fetch(`/api/teams/${teamId}`), fetch(`/api/teams/${teamId}/workflow`)]);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || tp.loadTeamError);
      }
      const payload = await res.json();
      const wf = wfRes.ok ? await wfRes.json().catch(() => ({})) : {};
      if (!payload.team || typeof payload.team !== 'object') throw new Error(tp.teamDataFormatError);
      if (!Array.isArray(payload.members)) payload.members = [];
      setTeamDetails(payload);
      setApprovalEnabled(Boolean(wf?.approval_enabled));
      setEditForm({ name: payload.team.name || '', description: payload.team.description || '' });
    } catch (error) {
      console.error('[TeamsPage] load error', error);
      toast({ variant: 'destructive', description: error.message || tp.loadTeamError, duration: 2000 });
      setTeamDetails(null);
    } finally {
      setMembersLoading(false);
    }
  }, [toast, tp.loadTeamError, tp.teamDataFormatError]);

  useEffect(() => {
    if (activeTeamId) loadTeam(activeTeamId);
    else setTeamDetails(null);
  }, [activeTeamId, refreshKey, loadTeam]);

  const handleDeleteDialogChange = useCallback((nextOpen) => {
    setDeleteOpen(nextOpen);
    if (!nextOpen) { setDeleteConfirm(''); setDeleteLoading(false); }
  }, []);

  const handleToggleApproval = async (enabled) => {
    if (!activeTeamId) return;
    setApprovalSaving(true);
    setApprovalEnabled(enabled);
    try {
      const res = await fetch(`/api/teams/${activeTeamId}/workflow`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approval_enabled: enabled }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || '更新审批设置失败');
      toast({ description: enabled ? '已开启版本审批流' : '已关闭版本审批流' });
    } catch (error) {
      console.error('[TeamsPage] update workflow error', error);
      setApprovalEnabled((prev) => !prev);
      toast({ variant: 'destructive', description: error.message || '更新审批设置失败' });
    } finally {
      setApprovalSaving(false);
    }
  };

  const runTeamMutation = async ({ url, method, body, successMessage, errorMessage, onSuccess }) => {
    try {
      const res = await fetch(url, {
        method,
        ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || errorMessage);
      toast({ description: successMessage });
      onSuccess?.();
      setRefreshKey((k) => k + 1);
      refresh();
    } catch (error) {
      console.error('[TeamsPage] action error', error);
      toast({ variant: 'destructive', description: error.message || errorMessage });
    }
  };

  const handleInviteMember = async () => {
    if (!inviteForm.email.trim()) { toast({ variant: 'destructive', description: tp.inviteEmailRequired }); return; }
    await runTeamMutation({
      url: `/api/teams/${activeTeamId}/members`, method: 'POST', body: { email: inviteForm.email.trim(), role: inviteForm.role },
      successMessage: tp.inviteSent, errorMessage: tp.inviteMemberError,
      onSuccess: () => { setInviteForm({ email: '', role: 'member' }); setInviteOpen(false); },
    });
  };

  const handleUpdateMember = (userId, updates) => runTeamMutation({
    url: `/api/teams/${activeTeamId}/members/${userId}`, method: 'PATCH', body: updates,
    successMessage: tp.memberUpdated, errorMessage: tp.updateMemberError,
  });

  const handleRemoveMember = (userId) => runTeamMutation({
    url: `/api/teams/${activeTeamId}/members/${userId}`, method: 'DELETE',
    successMessage: tp.memberRemoved, errorMessage: tp.removeMemberError,
  });

  const handleSaveTeam = () => runTeamMutation({
    url: `/api/teams/${activeTeamId}`, method: 'PATCH', body: { name: editForm.name, description: editForm.description },
    successMessage: tp.teamUpdated, errorMessage: tp.updateTeamError, onSuccess: () => setEditOpen(false),
  });

  const handleTransferOwnership = async () => {
    if (!transferTarget) { toast({ variant: 'destructive', description: tp.selectTransferTarget }); return; }
    await runTeamMutation({
      url: `/api/teams/${activeTeamId}/transfer`, method: 'POST', body: { targetUserId: transferTarget },
      successMessage: tp.ownershipTransferred, errorMessage: tp.transferOwnershipError,
      onSuccess: () => { setTransferOpen(false); setTransferTarget(''); },
    });
  };

  const handleDeleteTeam = async () => {
    if (!activeTeamId || !activeTeam) return;
    if (deleteConfirm.trim() !== activeTeam.name) { toast({ variant: 'destructive', description: tp.deleteConfirmRequired }); return; }
    setDeleteLoading(true);
    try {
      await deleteTeam(activeTeamId);
      toast({ description: tp.teamDeleted });
      setDeleteOpen(false); setDeleteConfirm(''); setTeamDetails(null); setRefreshKey((k) => k + 1);
    } catch (error) {
      console.error('[TeamsPage] delete team error', error);
      toast({ variant: 'destructive', description: error.message || tp.deleteTeamError });
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleLeaveTeam = async () => {
    setLeaveLoading(true);
    try {
      await leaveTeam(activeTeamId);
      toast({ description: tp.leftTeam });
      setLeaveOpen(false); setRefreshKey((k) => k + 1); refresh();
    } catch (error) {
      console.error('[TeamsPage] leave team error', error);
      toast({ variant: 'destructive', description: error.message || tp.leaveTeamError });
    } finally {
      setLeaveLoading(false);
    }
  };

  const handleAcceptInvite = async (teamId) => {
    try {
      await acceptInvite(teamId);
      toast({ description: tp.joinedTeam });
      setRefreshKey((k) => k + 1); refresh();
    } catch (error) {
      console.error('[TeamsPage] accept invite error', error);
      toast({ variant: 'destructive', description: error.message || tp.acceptInviteError });
    }
  };

  const transferableMembers = useMemo(
    () => (teamDetails?.members || []).filter((m) => m.user_id && m.user_id !== activeMembership?.userId && m.status === 'active'),
    [teamDetails, activeMembership]
  );
  const currentUserDisplayName = user ? (user.fullName || user.username || user.primaryEmailAddress?.emailAddress || user.id) : null;
  const ownerDisplayName = useMemo(() => {
    if (!teamDetails?.team) return '';
    if (teamDetails.team.owner_display_name) return teamDetails.team.owner_display_name;
    const ownerM = teamDetails.members?.find((m) => m.role === 'owner');
    if (ownerM) return ownerM.display_name || ownerM.email || ownerM.user_id || tp.defaultOwnerName;
    return teamDetails.team.owner_id === user?.id ? (currentUserDisplayName || teamDetails.team.owner_id) : teamDetails.team.owner_id;
  }, [teamDetails, user, currentUserDisplayName, tp.defaultOwnerName]);

  const formatMemberId = (member) => member.display_name || member.email || member.user_id || tp.defaultPendingMember;

  const statCards = teamDetails ? [
    { Icon: Shield, label: tp.owner, value: ownerDisplayName || teamDetails.team.owner_id, cardCls: 'from-primary/5 hover:border-primary/30', iconBg: 'bg-primary/10', iconCls: 'text-primary', truncate: true },
    { Icon: Users, label: tp.membersCount, value: teamDetails.members?.filter((m) => m.status === 'active').length || 0, cardCls: 'from-blue-500/5 hover:border-blue-500/30', iconBg: 'bg-blue-500/10', iconCls: 'text-blue-500 dark:text-blue-300' },
    { Icon: Mail, label: tp.pendingInvites, value: teamDetails.members?.filter((m) => m.status === 'pending').length || 0, cardCls: 'from-amber-500/5 hover:border-amber-500/30', iconBg: 'bg-amber-500/10', iconCls: 'text-amber-500 dark:text-amber-300' },
  ] : [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/10">
      <div className="container mx-auto max-w-6xl px-4 py-10 space-y-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-4xl font-bold tracking-tight bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent dark:text-foreground dark:bg-none">{tp.title}</h1>
            <p className="text-muted-foreground mt-2 text-base">{tp.subtitle}</p>
          </div>
          <Button onClick={() => router.push('/teams/new')} disabled={ownedLimitReached} title={ownedLimitReached ? (tp.limitReached || '已达上限') : ''} className="transition-all duration-200 hover:shadow-md hover:scale-[1.02] bg-gradient-to-r from-primary to-primary/90">
            <Plus className="mr-2 h-4 w-4" />{tp.createTeam}{ownedLimitReached && ` (${tp.limitReached || '已达上限'})`}
          </Button>
        </div>

        <Card className="shadow-lg border-0 bg-card/95 backdrop-blur-sm transition-all duration-300 hover:shadow-xl">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-2xl">{activeTeam ? activeTeam.name : tp.noTeamSelected}</CardTitle>
              {activeTeam && (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span>{tp.role}：{ROLE_LABELS[activeMembership?.role] || tp.unknownRole}</span>
                  {activeTeam.is_personal && <Badge variant="secondary">{tp.personalSpace}</Badge>}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:items-end">
              <Select value={activeTeamId || undefined} onValueChange={selectTeam} disabled={teamLoading || teams.length === 0}>
                <SelectTrigger className="w-[240px]"><SelectValue placeholder={tp.selectTeam} /></SelectTrigger>
                <SelectContent>
                  {teams.map((m) => (
                    <SelectItem key={m.team.id} value={m.team.id}>{m.team.name} {m.status === 'pending' ? tp.pending : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!activeTeam && teams.length === 0 && <p className="text-sm text-muted-foreground">{tp.noTeamsMessage}</p>}
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {membersLoading && !teamDetails ? (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  {[1, 2, 3].map((i) => <div key={i} className="rounded-lg border p-4 space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-6 w-16" /></div>)}
                </div>
                <div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-16 w-full" /></div>
              </div>
            ) : teamDetails ? (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  {statCards.map(({ Icon, label, value, cardCls, iconBg, iconCls, truncate }) => (
                    <div key={label} className={`rounded-xl border border-border/50 bg-gradient-to-br to-transparent p-5 transition-all duration-200 hover:shadow-md ${cardCls}`}>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <div className={`p-1.5 rounded-md ${iconBg}`}><Icon className={`h-4 w-4 ${iconCls}`} /></div>
                        {label}
                      </div>
                      <p className={`mt-3 text-lg font-semibold ${truncate ? 'truncate' : ''}`}>{value}</p>
                    </div>
                  ))}
                </div>

                {teamDetails.team.description && (
                  <div className="rounded-lg bg-muted/30 p-4 border border-border/40">
                    <h3 className="text-sm font-medium text-muted-foreground">{tp.teamDescription}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-foreground/80">{teamDetails.team.description}</p>
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  {isManager && !isPersonalTeam && (
                    <div className="w-full rounded-lg border border-border/50 p-4 bg-muted/20 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">版本审批流</p>
                        <p className="text-xs text-muted-foreground">开启后，团队内新建/改版将进入审批，不会直接发布</p>
                      </div>
                      <Switch checked={approvalEnabled} onCheckedChange={handleToggleApproval} disabled={approvalSaving} />
                    </div>
                  )}

                  {isManager && !isPersonalTeam && (
                    <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
                      <DialogTrigger asChild><Button><UserPlus className="mr-2 h-4 w-4" />{tp.inviteMember}</Button></DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>{tp.inviteMemberDialog.title}</DialogTitle>
                          <DialogDescription>{tp.inviteMemberDialog.description}</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                          <div className="space-y-2">
                            <Label htmlFor="invite-email">{tp.inviteMemberDialog.emailLabel}</Label>
                            <Input id="invite-email" type="email" placeholder={tp.inviteMemberDialog.emailPlaceholder} value={inviteForm.email} onChange={(e) => setInviteForm((p) => ({ ...p, email: e.target.value }))} />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="invite-role">{tp.inviteMemberDialog.roleLabel}</Label>
                            <Select value={inviteForm.role} onValueChange={(role) => setInviteForm((p) => ({ ...p, role }))}>
                              <SelectTrigger id="invite-role"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="member">{tp.member}</SelectItem>
                                <SelectItem value="admin">{tp.admin}</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setInviteOpen(false)}>{tp.inviteMemberDialog.cancel}</Button>
                          <Button onClick={handleInviteMember}>{tp.inviteMemberDialog.sendInvite}</Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}

                  {isManager && (
                    <Dialog open={editOpen} onOpenChange={setEditOpen}>
                      <DialogTrigger asChild><Button variant="secondary">{tp.editTeam}</Button></DialogTrigger>
                      <DialogContent>
                        <DialogHeader><DialogTitle>{tp.editTeamDialog.title}</DialogTitle></DialogHeader>
                        <div className="space-y-4 py-4">
                          <div className="space-y-2">
                            <Label htmlFor="team-name">{tp.editTeamDialog.teamNameLabel}</Label>
                            <Input id="team-name" value={editForm.name} onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))} />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="team-description">{tp.editTeamDialog.teamDescriptionLabel}</Label>
                            <Input id="team-description" value={editForm.description} onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))} placeholder={tp.editTeamDialog.descriptionPlaceholder} />
                          </div>
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setEditOpen(false)}>{tp.editTeamDialog.cancel}</Button>
                          <Button onClick={handleSaveTeam}>{tp.editTeamDialog.save}</Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}

                  {isOwner && transferableMembers.length > 0 && (
                    <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
                      <DialogTrigger asChild><Button variant="outline"><ArrowRightLeft className="mr-2 h-4 w-4" />{tp.transferOwnership}</Button></DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>{tp.transferOwnershipDialog.title}</DialogTitle>
                          <DialogDescription>{tp.transferOwnershipDialog.description}</DialogDescription>
                        </DialogHeader>
                        <div className="py-4">
                          <Label className="mb-2 block text-sm font-medium">{tp.transferOwnershipDialog.selectMemberLabel}</Label>
                          <Select value={transferTarget} onValueChange={setTransferTarget}>
                            <SelectTrigger><SelectValue placeholder={tp.transferOwnershipDialog.selectMemberPlaceholder} /></SelectTrigger>
                            <SelectContent>
                              {transferableMembers.map((m) => (
                                <SelectItem key={m.user_id || m.email} value={m.user_id || m.email}>{formatMemberId(m)}（{ROLE_LABELS[m.role] || m.role}）</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setTransferOpen(false)}>{tp.transferOwnershipDialog.cancel}</Button>
                          <Button onClick={handleTransferOwnership}>{tp.transferOwnershipDialog.transfer}</Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}

                  {isOwner && !isPersonalTeam && (
                    <Dialog open={deleteOpen} onOpenChange={handleDeleteDialogChange}>
                      <DialogTrigger asChild><Button variant="destructive"><Trash2 className="mr-2 h-4 w-4" />{tp.deleteTeam}</Button></DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>{tp.deleteTeamDialog.title}</DialogTitle>
                          <DialogDescription>{tp.deleteTeamDialog.description}</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3 py-2">
                          <p className="text-sm text-muted-foreground">{tp.deleteTeamDialog.confirmLabel} <span className="font-semibold">{activeTeam?.name}</span></p>
                          <Input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder={tp.deleteTeamDialog.confirmPlaceholder} autoFocus />
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => handleDeleteDialogChange(false)} disabled={deleteLoading}>{tp.deleteTeamDialog.cancel}</Button>
                          <Button variant="destructive" onClick={handleDeleteTeam} disabled={deleteLoading}>
                            {deleteLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{tp.deleteTeamDialog.delete}
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}

                  {!isPersonalTeam && <Button variant="outline" asChild><Link href="/teams/invites">{tp.viewInvites}</Link></Button>}

                  {activeMembership && activeMembership.role !== 'owner' && (
                    <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
                      <DialogTrigger asChild><Button variant="destructive"><UserMinus className="mr-2 h-4 w-4" />{tp.leaveTeam}</Button></DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>{tp.leaveTeamDialog.title}</DialogTitle>
                          <DialogDescription>{tp.leaveTeamDialog.description}</DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setLeaveOpen(false)} disabled={leaveLoading}>{tp.leaveTeamDialog.cancel}</Button>
                          <Button variant="destructive" onClick={handleLeaveTeam} disabled={leaveLoading}>
                            {leaveLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{tp.leaveTeamDialog.confirm}
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-semibold">{tp.teamMembers}</h2>
                    {membersLoading && <div className="flex items-center gap-2 text-sm text-muted-foreground animate-pulse"><Loader2 className="h-4 w-4 animate-spin" />{tp.loading}</div>}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border/50 bg-card/50">
                    <table className="min-w-full divide-y divide-border text-sm">
                      <thead className="bg-muted/30">
                        <tr className="text-left text-muted-foreground">
                          {[tp.memberColumn, tp.role, tp.statusColumn, tp.joinTimeColumn, tp.actionsColumn].map((h) => (
                            <th key={h} className="px-4 py-3 font-semibold">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-card/30">
                        {teamDetails.members?.map((member) => {
                          const isManagedTarget = isManager && member.user_id && member.user_id !== activeTeam?.owner_id;
                          return (
                            <tr key={member.user_id || member.email} className="transition-colors duration-150 hover:bg-muted/30">
                              <td className="px-4 py-3 font-mono text-xs sm:text-sm">
                                <div className="flex items-center gap-2">
                                  <div className="h-8 w-8 rounded-full bg-gradient-to-br from-primary/20 to-primary/10 flex items-center justify-center text-xs font-semibold">
                                    {(formatMemberId(member).charAt(0) || '?').toUpperCase()}
                                  </div>
                                  <span className="truncate max-w-[200px]">{formatMemberId(member)}</span>
                                </div>
                              </td>
                              <td className="px-4 py-3"><Badge variant={member.role === 'owner' ? 'default' : 'secondary'} className="font-medium">{ROLE_LABELS[member.role] || member.role}</Badge></td>
                              <td className="px-4 py-3 capitalize">
                                {member.status === 'active' ? (
                                  <Badge variant="outline" className="border-green-500/50 text-green-600 dark:text-green-400">{tp.statusActive}</Badge>
                                ) : member.status === 'pending' ? (
                                  <Badge variant="secondary" className="border-amber-500/50 text-amber-600 dark:text-amber-400">{tp.statusPending}</Badge>
                                ) : member.status}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground text-xs">{member.joined_at ? new Date(member.joined_at).toLocaleString() : '-'}</td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap gap-2">
                                  {member.status === 'pending' && member.user_id === activeMembership?.userId && (
                                    <Button size="sm" variant="secondary" onClick={() => handleAcceptInvite(activeTeamId)}>{tp.acceptInviteButton}</Button>
                                  )}
                                  {isManagedTarget && member.status === 'active' && member.role !== 'admin' && member.role !== 'owner' && (
                                    <Button size="sm" variant="secondary" onClick={() => handleUpdateMember(member.user_id, { role: 'admin' })}>{tp.promoteToAdmin}</Button>
                                  )}
                                  {isManagedTarget && member.status === 'active' && member.role === 'admin' && (
                                    <Button size="sm" variant="outline" onClick={() => handleUpdateMember(member.user_id, { role: 'member' })}>{tp.demoteToMember}</Button>
                                  )}
                                  {isManagedTarget && (
                                    <Button size="sm" variant="destructive" onClick={() => handleRemoveMember(member.user_id)}>{tp.removeButton}</Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
          {!teamDetails && !membersLoading && (
            <CardFooter className="flex flex-col items-center gap-4 py-12 bg-muted/10 rounded-b-lg">
              {teams.length === 0 ? (
                <div className="text-center space-y-3">
                  <p className="text-muted-foreground text-base">{tp.noTeamsCreate}</p>
                  <Button onClick={() => router.push('/teams/new')} className="transition-all duration-200 hover:shadow-md hover:scale-[1.02]">
                    <Plus className="mr-2 h-4 w-4" />{tp.createTeamButton}
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground text-base">{tp.selectTeamToView}</p>
              )}
            </CardFooter>
          )}
        </Card>
      </div>
    </div>
  );
}
