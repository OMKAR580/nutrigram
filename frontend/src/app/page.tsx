import { Navbar } from "@/components/hero/Navbar";
import { HeroSection } from "@/components/hero/HeroSection";
import { FeaturedProductsSection } from "@/components/products/FeaturedProductsSection";
import { ShopByCategorySection } from "@/components/categories/ShopByCategorySection";
import { StorySection } from "@/components/story/StorySection";
import { WhyChooseSection } from "@/components/why-choose/WhyChooseSection";
import { FinalCTASection } from "@/components/cta/FinalCTASection";
import { FooterSection } from "@/components/footer/FooterSection";

export default function HomePage() {
  return (
    <>
      <Navbar />
      <HeroSection />
      <FeaturedProductsSection />
      <ShopByCategorySection />
      <StorySection />
      <WhyChooseSection />
      <FinalCTASection />
      <FooterSection />
    </>
  );
}
