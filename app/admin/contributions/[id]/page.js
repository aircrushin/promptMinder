"use client";
import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import { getAdminHeaders } from "@/lib/admin-client";
import { CheckCircle, XCircle, Clock, ArrowLeft, User, Mail, Calendar, Tag, FileText, AlertCircle, Loader2 } from "lucide-react";

const STATUS_META = {
  pending: { variant: "default", Icon: Clock },
  approved: { variant: "success", Icon: CheckCircle },
  rejected: { variant: "destructive", Icon: XCircle },
};

export default function ContributionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useLanguage();
  const tc = t.admin.contributions;
  const td = tc.detailPage;
  const [contribution, setContribution] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [adminNotes, setAdminNotes] = useState("");
  const [publishToPrompts, setPublishToPrompts] = useState(true);

  const fetchContribution = useCallback(async () => {
    try {
      const res = await fetch(`/api/contributions/${params.id}`, { headers: getAdminHeaders({ json: false }) });
      if (res.ok) {
        const data = await res.json();
        setContribution(data);
        setAdminNotes(data.admin_notes || "");
      } else {
        toast({ title: td.loadError, description: td.loadErrorDesc, variant: "destructive" });
      }
    } catch (error) {
      console.error("Failed to fetch contribution:", error);
      toast({ title: td.loadError, description: td.loadErrorDesc, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [params.id, td, toast]);

  useEffect(() => { fetchContribution(); }, [fetchContribution]);

  const handleReview = async (status) => {
    setProcessing(true);
    try {
      const res = await fetch(`/api/contributions/${params.id}`, {
        method: "PATCH",
        headers: getAdminHeaders(),
        body: JSON.stringify({ status, adminNotes: adminNotes.trim(), publishToPrompts: status === "approved" && publishToPrompts }),
      });
      if (res.ok) {
        toast({
          title: td.reviewSuccess,
          description: status === "approved"
            ? td.reviewSuccessApproved + (publishToPrompts ? td.reviewSuccessPublished : "")
            : td.reviewSuccessRejected,
        });
        router.push("/admin/contributions");
      } else {
        const err = await res.json();
        toast({ title: td.reviewError, description: err.error || td.reviewErrorRetry, variant: "destructive" });
      }
    } catch (error) {
      console.error("Failed to review contribution:", error);
      toast({ title: td.reviewError, description: td.reviewErrorRetry, variant: "destructive" });
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto py-8 px-4 max-w-5xl space-y-6">
        <Skeleton className="h-10 w-48" />
        <Card>
          <CardHeader><Skeleton className="h-8 w-2/3" /><Skeleton className="h-4 w-1/3" /></CardHeader>
          <CardContent className="space-y-4"><Skeleton className="h-40 w-full" /><Skeleton className="h-20 w-full" /></CardContent>
        </Card>
      </div>
    );
  }

  if (!contribution) {
    return (
      <div className="container mx-auto py-8 px-4 max-w-5xl">
        <Card className="p-12 text-center">
          <AlertCircle className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
          <h3 className="text-lg font-semibold mb-2">{td.notFound}</h3>
          <p className="text-muted-foreground mb-6">{td.notFoundDesc}</p>
          <Link href="/admin/contributions"><Button><ArrowLeft className="w-4 h-4 mr-2" />{td.backToList}</Button></Link>
        </Card>
      </div>
    );
  }

  const { variant, Icon } = STATUS_META[contribution.status] || STATUS_META.pending;

  return (
    <div className="container mx-auto py-8 px-4 max-w-5xl">
      <div className="mb-6">
        <Link href="/admin/contributions"><Button variant="ghost" size="sm"><ArrowLeft className="w-4 h-4 mr-2" />{td.backToList}</Button></Link>
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="text-2xl mb-2">{contribution.title}</CardTitle>
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <Badge variant="outline" className="flex items-center gap-1"><Tag className="w-3 h-3" />{contribution.role_category}</Badge>
                  <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{new Date(contribution.created_at).toLocaleString()}</span>
                </div>
              </div>
              <Badge variant={variant} className="flex items-center gap-1 w-fit text-sm">
                <Icon className="w-4 h-4 mr-1" />{tc.status[contribution.status] || tc.status.pending}
              </Badge>
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><FileText className="w-5 h-5" />{td.promptContent}</CardTitle></CardHeader>
          <CardContent>
            <div className="bg-muted p-4 rounded-lg"><pre className="whitespace-pre-wrap font-mono text-sm">{contribution.content}</pre></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><User className="w-5 h-5" />{tc.contributorInfo}</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label className="text-muted-foreground">{td.contributorName}</Label>
                <p className="font-medium">{contribution.contributor_name || td.contributorNotProvided}</p>
              </div>
              <div className="space-y-1">
                <Label className="text-muted-foreground">{td.contributorEmail}</Label>
                <p className="font-medium flex items-center gap-2">
                  {contribution.contributor_email ? <><Mail className="w-4 h-4" />{contribution.contributor_email}</> : td.contributorNotProvided}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {contribution.reviewed_at && (
          <Card>
            <CardHeader><CardTitle className="text-lg">{td.reviewInfo}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1"><Label className="text-muted-foreground">{tc.reviewedAt}</Label><p className="font-medium">{new Date(contribution.reviewed_at).toLocaleString()}</p></div>
                <div className="space-y-1"><Label className="text-muted-foreground">{tc.reviewedBy}</Label><p className="font-medium">{contribution.reviewed_by || tc.system}</p></div>
              </div>
              {contribution.admin_notes && (
                <div className="space-y-1"><Label className="text-muted-foreground">{tc.reviewNotesLabel}</Label><div className="bg-muted p-3 rounded-lg"><p className="text-sm">{contribution.admin_notes}</p></div></div>
              )}
              {contribution.published_prompt_id && (
                <div className="space-y-1">
                  <Label className="text-muted-foreground">{td.publishedPrompt}</Label>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-600 dark:text-green-300" />
                    <Link href={`/prompts/${contribution.published_prompt_id}`} className="text-sm text-blue-600 hover:underline dark:text-blue-300">{td.viewPublishedPrompt}</Link>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {contribution.status === "pending" && (
          <Card className="border-primary/50 shadow-md">
            <CardHeader className="bg-primary/5"><CardTitle className="text-lg flex items-center gap-2"><CheckCircle className="w-5 h-5" />{td.quickReview}</CardTitle></CardHeader>
            <CardContent className="pt-6 space-y-5">
              <div className="flex items-center space-x-2 p-4 bg-muted/50 border border-dashed rounded-lg">
                <Switch id="publish-to-prompts" checked={publishToPrompts} onCheckedChange={setPublishToPrompts} />
                <Label htmlFor="publish-to-prompts" className="cursor-pointer flex-1">
                  <span className="font-medium">{td.autoPublishLabel}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{td.autoPublishDesc}</span>
                </Label>
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-notes">{td.adminNotes}</Label>
                <Textarea id="admin-notes" placeholder={td.adminNotesPlaceholder} value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} rows={3} />
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button onClick={() => handleReview("approved")} disabled={processing} className="flex-1 bg-green-700 text-white hover:bg-green-800">
                  {processing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{tc.processing}</> : <><CheckCircle className="w-4 h-4 mr-2" />{td.approveButton}</>}
                </Button>
                <Button onClick={() => handleReview("rejected")} disabled={processing} variant="destructive" className="flex-1">
                  {processing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{tc.processing}</> : <><XCircle className="w-4 h-4 mr-2" />{td.rejectButton}</>}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
