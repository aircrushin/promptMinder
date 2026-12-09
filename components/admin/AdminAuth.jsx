"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Shield, Mail, Loader2, AlertCircle } from "lucide-react";

const clearAdminSession = () => {
  localStorage.removeItem("admin_token");
  localStorage.removeItem("admin_email");
};

export default function AdminAuth({ children }) {
  const [isVerified, setIsVerified] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const { isLoaded: isClerkLoaded, isSignedIn, user } = useUser();

  const verifyByEmail = async (targetEmail, stopLoading = false) => {
    setError("");
    setIsVerifying(true);
    try {
      const response = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "验证失败");
      localStorage.setItem("admin_token", data.token);
      localStorage.setItem("admin_email", data.email);
      setIsVerified(true);
    } catch (err) {
      setError(err.message || "验证失败，请重试");
    } finally {
      setIsVerifying(false);
      if (stopLoading) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isClerkLoaded) return;
    const token = localStorage.getItem("admin_token");
    const savedEmail = localStorage.getItem("admin_email");
    if (token && savedEmail) {
      fetch(`/api/admin/verify?token=${encodeURIComponent(token)}`)
        .then((res) => (res.ok ? setIsVerified(true) : clearAdminSession()))
        .catch(() => clearAdminSession())
        .finally(() => setIsLoading(false));
    } else if (!isSignedIn) {
      setIsLoading(false);
    } else {
      const primary = user?.primaryEmailAddress?.emailAddress || "";
      setEmail(primary);
      verifyByEmail(primary, true);
    }
  }, [isClerkLoaded, isSignedIn, user]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-primary" />
          <p className="text-muted-foreground">验证中...</p>
        </div>
      </div>
    );
  }

  if (!isVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1 text-center">
            <div className="flex justify-center mb-4">
              <div className="p-3 bg-primary/10 rounded-full">
                <Shield className="w-8 h-8 text-primary" />
              </div>
            </div>
            <CardTitle className="text-2xl">{isSignedIn ? "管理后台验证" : "请先登录"}</CardTitle>
            <CardDescription>
              {isSignedIn ? "请输入您的管理员邮箱以访问审核后台" : "管理员后台需要使用已验证的 Prompt Minder 账号登录。"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!isSignedIn ? (
              <Button asChild className="w-full"><Link href="/sign-in?redirect_url=/admin">登录并继续</Link></Button>
            ) : (
              <>
                <form onSubmit={(e) => { e.preventDefault(); verifyByEmail(email); }} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="email">邮箱地址</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
                      <Input id="email" type="email" placeholder="admin@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required className="pl-10" disabled={isVerifying} />
                    </div>
                  </div>
                  {error && (
                    <div className="flex items-start gap-2 p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
                      <AlertCircle className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" />
                      <p className="text-sm text-destructive">{error}</p>
                    </div>
                  )}
                  <Button type="submit" className="w-full" disabled={isVerifying || !email.trim()}>
                    {isVerifying ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />验证中...</> : "验证并进入"}
                  </Button>
                </form>
                <div className="mt-6 p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground text-center">💡 提示：只有管理员邮箱才能访问此页面</p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}

export function useAdminAuth() {
  const [email, setEmail] = useState("");
  useEffect(() => {
    const savedEmail = localStorage.getItem("admin_email");
    if (savedEmail) setEmail(savedEmail);
  }, []);
  const logout = () => {
    clearAdminSession();
    window.location.reload();
  };
  return { email, logout };
}
