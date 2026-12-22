import { lazy, Suspense, useEffect } from "react";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import { Toaster } from "@/components/ui/toaster";
import NotFound from "@/pages/not-found";
import Layout from "@/components/Layout";
import ToolPageTransition from "@/components/ToolPageTransition";
import { FileVaultProvider } from "@/context/FileVault";
import { AuthProvider, useAuth } from "@/context/Auth";
import { ToolPreferencesProvider } from "@/context/ToolPreferences";
import { features } from "@/brand";
import UnlockPdfDialog from "@/components/UnlockPdfDialog";
import Home from "@/pages/Home";
import AuthPage from "@/pages/Auth";
const MergePdf = lazy(() => import("@/pages/MergePdf"));
const SplitPdf = lazy(() => import("@/pages/SplitPdf"));
const CompressPdf = lazy(() => import("@/pages/CompressPdf"));
const PdfToImage = lazy(() => import("@/pages/PdfToImage"));
const ImageToPdf = lazy(() => import("@/pages/ImageToPdf"));
const WatermarkPdf = lazy(() => import("@/pages/WatermarkPdf"));
const ProtectPdf = lazy(() => import("@/pages/ProtectPdf"));
const PhoneSignature = lazy(() => import("@/pages/PhoneSignature"));
const ReceiveSignature = lazy(() => import("@/pages/ReceiveSignature"));
const SigningRequests = lazy(() => import("@/pages/SigningRequests"));
const EditPdf = lazy(() => import("@/pages/EditPdf"));
const OcrPdf = lazy(() => import("@/pages/OcrPdf"));
const WordToPdf = lazy(() => import("@/pages/WordToPdf"));
const PowerpointToPdf = lazy(() => import("@/pages/PowerpointToPdf"));
const ExcelToPdf = lazy(() => import("@/pages/ExcelToPdf"));
const AddPageNumbers = lazy(() => import("@/pages/AddPageNumbers"));
const RepairPdf = lazy(() => import("@/pages/RepairPdf"));
const PdfToWord = lazy(() => import("@/pages/PdfToWord"));
const OrganizePdf = lazy(() => import("@/pages/OrganizePdf"));
const HeadersFooters = lazy(() => import("@/pages/HeadersFooters"));
const CropPdf = lazy(() => import("@/pages/CropPdf"));
const ComparePdf = lazy(() => import("@/pages/ComparePdf"));
const PdfToExcel = lazy(() => import("@/pages/PdfToExcel"));
const ReadPdf = lazy(() => import("@/pages/ReadPdf"));
const FillForm = lazy(() => import("@/pages/FillForm"));
const RemoveBlankPages = lazy(() => import("@/pages/RemoveBlankPages"));
const Guides = lazy(() => import("@/pages/Guides"));
const GuideArticle = lazy(() => import("@/pages/GuideArticle"));

// Heavier tools load on demand so the first install stays small.
const RedactPdf = lazy(() => import("@/pages/RedactPdf"));
const ScanDocument = lazy(() => import("@/pages/ScanDocument"));
const Letterhead = lazy(() => import("@/pages/Letterhead"));
const QrCentre = lazy(() => import("@/pages/QrCentre"));
const MeetingCentre = lazy(() => import("@/pages/MeetingCentre"));
const MeetingRegistration = lazy(() => import("@/pages/MeetingRegistration"));
const DynamicQr = lazy(() => import("@/pages/DynamicQr"));
const QrTools = lazy(() => import("@/pages/QrTools"));
const ImageConvert = lazy(() => import("@/pages/ImageConvert"));

const AUTH_PATHS = ["/sign-in", "/create-account", "/verify"];

function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    // Links like "/#tools" should land on that section, not the page top.
    const target = window.location.hash && document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [location]);
  return null;
}

const PageLoading = () => (
  <div role="status" className="flex min-h-[50vh] items-center justify-center gap-3 text-muted-foreground">
    <Loader2 className="animate-spin" size={22} aria-hidden="true" /><span>Opening tool…</span>
  </div>
);

function Tools() {
  return (
    <Layout>
      <Suspense fallback={<PageLoading />}>
        <ToolPageTransition>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/merge-pdfs" component={MergePdf} />
          <Route path="/split-pdf" component={SplitPdf} />
          <Route path="/organize-pdf" component={OrganizePdf} />
          <Route path="/remove-blank-pages" component={RemoveBlankPages} />
          <Route path="/fill-form" component={FillForm} />
          <Route path="/compress-pdf" component={CompressPdf} />
          <Route path="/page-numbers" component={AddPageNumbers} />
          <Route path="/headers-footers" component={HeadersFooters} />
          <Route path="/crop-pdf" component={CropPdf} />
          <Route path="/compare-pdf" component={ComparePdf} />
          <Route path="/pdf-to-excel" component={PdfToExcel} />
          <Route path="/read-pdf" component={ReadPdf} />
          <Route path="/guides" component={Guides} />
          <Route path="/guides/:slug" component={GuideArticle} />
          <Route path="/repair-pdf" component={RepairPdf} />
          <Route path="/pdf-to-image" component={PdfToImage} />
          <Route path="/image-to-pdf" component={ImageToPdf} />
          <Route path="/scan" component={ScanDocument} />
          <Route path="/watermark-pdf" component={WatermarkPdf} />
          <Route path="/letterhead" component={Letterhead} />
          <Route path="/qr-codes" component={QrCentre} />
          <Route path="/qr-codes/static" component={QrTools} />
          <Route path="/qr-codes/dynamic" component={DynamicQr} />
          <Route path="/meetings" component={MeetingCentre} />
          <Route path="/meetings/:id" component={MeetingCentre} />
          <Route path="/convert-images" component={ImageConvert} />
          <Route path="/protect-pdf" component={ProtectPdf} />
          <Route path="/redact-pdf" component={RedactPdf} />
          <Route path="/signing/requests/:id" component={SigningRequests} />
          <Route path="/signing/requests" component={SigningRequests} />
          <Route path="/sign-pdf">{() => <EditPdf intent="sign" />}</Route>
          <Route path="/edit-pdf">{() => <EditPdf intent="edit" />}</Route>
          <Route path="/ocr-pdf" component={OcrPdf} />
          <Route path="/word-to-pdf" component={WordToPdf} />
          <Route path="/powerpoint-to-pdf" component={PowerpointToPdf} />
          <Route path="/excel-to-pdf" component={ExcelToPdf} />
          <Route path="/pdf-to-word" component={PdfToWord} />
          <Route component={NotFound} />
        </Switch>
        </ToolPageTransition>
      </Suspense>
      <UnlockPdfDialog />
    </Layout>
  );
}

function Gate() {
  const { status } = useAuth();
  const [location] = useLocation();
  const onAuthPage = AUTH_PATHS.includes(location);

  if (location === "/signing/phone") return <Suspense fallback={<PageLoading />}><PhoneSignature /></Suspense>;
  if (location === "/signing/receive") return <Suspense fallback={<PageLoading />}><ReceiveSignature /></Suspense>;

  if (/^\/register\/[A-Za-z0-9_-]{32}$/.test(location)) return <Suspense fallback={<PageLoading />}><MeetingRegistration key={location} /></Suspense>;

  if (!features.authRequired) {
    return onAuthPage ? <Redirect to="/" /> : <Tools />;
  }
  if (status === "loading") return <PageLoading />;
  if (status === "signed-out") {
    if (!onAuthPage) return <Redirect to="/sign-in" />;
    return (
      <Switch>
        <Route path="/verify">{() => <AuthPage fromLink />}</Route>
        <Route>{() => <AuthPage />}</Route>
      </Switch>
    );
  }
  // Signed in: an old email link or bookmark to an auth page goes home.
  if (onAuthPage) return <Redirect to="/" />;
  return <Tools />;
}

function SessionWorkspace() {
  const { user, status } = useAuth();
  const [location] = useLocation();
  // Public invitation secrets must survive the asynchronous staff-session check.
  // Keep these screens outside the account-keyed local-tool workspace.
  if (location === "/signing/phone") return <Suspense fallback={<PageLoading />}><PhoneSignature /></Suspense>;
  if (location === "/signing/receive") return <Suspense fallback={<PageLoading />}><ReceiveSignature /></Suspense>;
  const scope = user?.email ?? status;
  return <ToolPreferencesProvider key={scope} scope={scope}><FileVaultProvider><ScrollToTop /><Gate /></FileVaultProvider></ToolPreferencesProvider>;
}

function App() {
  return (
    <AuthProvider>
      <SessionWorkspace />
      <Toaster />
    </AuthProvider>
  );
}

export default App;
