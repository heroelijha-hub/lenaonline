import ShopPage from '@/app/shop/page';
import prisma from '@/lib/prisma';
import { notFound, permanentRedirect } from 'next/navigation';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const resolvedParams = await params;
  const storeName = process.env.NEXT_PUBLIC_STORE_NAME || "LEÑA ONLINE SL";
  
  // Find category by slug OR by id (UUID fallback)
  const category = await prisma.category.findFirst({
    where: { 
      OR: [
        { slug: resolvedParams.slug },
        { id: resolvedParams.slug }
      ]
    },
    select: { id: true, name: true, slug: true, metaTitle: true, metaDescription: true, metaKeywords: true }
  });
  
  if (!category) {
    return {
      title: `Category not found - ${storeName}`,
    };
  }

  const canonicalSlug = category.slug || category.id;

  return {
    title: category?.metaTitle ? category.metaTitle : `${category?.name || 'Category'} | ${storeName}`,
    description: category?.metaDescription || `Shop products in ${category?.name}`,
    keywords: category?.metaKeywords || undefined,
    alternates: {
      canonical: `/product-category/${canonicalSlug}`,
    },
    openGraph: {
      title: category?.metaTitle || category?.name || 'Category',
      description: category?.metaDescription || `Shop products in ${category?.name}`,
      url: `${process.env.NEXT_PUBLIC_SITE_URL || ''}/product-category/${canonicalSlug}`,
      siteName: storeName,
      type: 'website',
    }
  };
}

export default async function ProductCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>,
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  
  // Check if requested slug is an ID or old format, and redirect to official clean slug
  const category = await prisma.category.findFirst({
    where: {
      OR: [
        { slug: resolvedParams.slug },
        { id: resolvedParams.slug }
      ]
    },
    select: { id: true, slug: true }
  });

  if (!category) {
    return notFound();
  }

  // 301 Permanent Redirect to canonical slug if accessed via ID / UUID
  if (category.slug && resolvedParams.slug !== category.slug) {
    permanentRedirect(`/product-category/${category.slug}`);
  }
  
  // Pass the slug as category to the shop page logic
  const newSearchParams = Promise.resolve({
    ...resolvedSearchParams,
    category: category.slug || category.id
  });
  
  return <ShopPage searchParams={newSearchParams} />;
}
