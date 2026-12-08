import { BottomCtaSection } from "@/features/landing/components/bottom-cta-section";
import { CtaBanner } from "@/features/landing/components/cta-banner";
import { LandingFooter } from "@/features/landing/components/footer";
import { HeroSection } from "@/features/landing/components/hero-section";
import { HowItWorksSection } from "@/features/landing/components/how-it-works-section";
import { LandingNavbar } from "@/features/landing/components/navbar";
import { PlatformSection } from "@/features/landing/components/platform-section";
import { ReviewInsightsPreview } from "@/features/landing/components/review-insights-preview";
import { StatsSection } from "@/features/landing/components/stats-section";
import { TestimonialsSection } from "@/features/landing/components/testimonials-section";
import { TryItSection } from "@/features/landing/components/try-it-section";
import { LandingMotionProvider } from "@/features/landing/motion";

export default function LandingPage() {
	return (
		<LandingMotionProvider>
			<div className="min-h-screen bg-[#10343a] text-[#f7fbfb]">
				<LandingNavbar />
				<main>
					<HeroSection />
					<ReviewInsightsPreview />
					<TryItSection />
					<CtaBanner />
					<PlatformSection />
					<HowItWorksSection />
					<StatsSection />
					<TestimonialsSection />
					<BottomCtaSection />
				</main>
				<LandingFooter />
			</div>
		</LandingMotionProvider>
	);
}
