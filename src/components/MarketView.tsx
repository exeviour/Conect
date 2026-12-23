import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  MessageCircle,
  Plus,
  Search,
  Star,
  Store,
  Tag,
} from 'lucide-react';
import type { MarketView as MarketViewMode, PostItem } from '../types';
import { ALL_CATEGORIES, SAMPLE_PRODUCTS, TOP_CATEGORIES } from '../data/constants';
import { getItemKey, resizeImageToDataUrl } from '../utils/storage';
import { CategoryIcon } from './IconMap';

interface MarketViewProps {
  posts: PostItem[];
  savedKeys: string[];
  onToggleSave: (key: string) => void;
  onAddPost: (post: PostItem) => Promise<boolean>;
  onUpdatePost: (post: PostItem) => Promise<boolean>;
  onMessageSeller: (productTitle: string) => void;
  onComingSoon: (name: string) => void;
}

function ProductThumb({ product }: { product: PostItem }) {
  if (product.photo) {
    return (
      <img
        src={product.photo}
        alt={product.title || 'Product'}
        className="w-full aspect-square object-cover bg-[#2a2c30]"
      />
    );
  }
  return (
    <div className="w-full aspect-square bg-[#2a2c30] flex items-center justify-center text-[#9fe08f]">
      <CategoryIcon iconKey={product.iconKey || 'package'} className="w-14 h-14" strokeWidth={1.5} />
    </div>
  );
}

export function MarketView({
  posts,
  savedKeys,
  onToggleSave,
  onAddPost,
  onUpdatePost,
  onMessageSeller,
  onComingSoon,
}: MarketViewProps) {
  const [mview, setMview] = useState<MarketViewMode>('Explore');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [search, setSearch] = useState('');
  const [activeProduct, setActiveProduct] = useState<PostItem | null>(null);

  // Create listing form state
  const [photo, setPhoto] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [town, setTown] = useState('');
  const [about, setAbout] = useState('');
  const [formMsg, setFormMsg] = useState('');

  const listings = posts.filter((p) => p.listing);

  const openProduct = (item: PostItem) => {
    if (!item.sample) {
      const updated = { ...item, clicks: (item.clicks || 0) + 1 };
      onUpdatePost(updated);
      setActiveProduct(updated);
    } else {
      setActiveProduct(item);
    }
  };

  if (activeProduct) {
    const key = getItemKey(activeProduct);
    const saved = savedKeys.includes(key);
    const priceVal = activeProduct.price ?? 0;

    return (
      <div className="space-y-3.5">
        <button
          type="button"
          onClick={() => setActiveProduct(null)}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-sm font-medium text-[#e8e9eb] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="bg-[#202124] rounded-2xl overflow-hidden border border-[#34373c]/80">
          <ProductThumb product={activeProduct} />
          <div className="p-4 space-y-3">
            <div>
              <h2 className="text-xl font-bold text-[#e8e9eb]">{activeProduct.title}</h2>
              <p className="text-2xl font-extrabold text-[#9fe08f] tabular-nums mt-1">
                ${priceVal.toFixed(2)}
              </p>
              <p className="text-xs text-[#9aa0a6] mt-1">
                {[activeProduct.category, activeProduct.town].filter(Boolean).join(' · ')}
              </p>
            </div>

            <p className="text-sm text-[#d0d3d8] leading-relaxed">
              {activeProduct.about || (activeProduct.sample ? 'Sample product for testing.' : '')}
            </p>

            <div className="space-y-2 pt-2">
              {activeProduct.sample ? (
                <button
                  type="button"
                  onClick={() => onMessageSeller(activeProduct.title || 'item')}
                  className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  Message seller
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const updated = { ...activeProduct, sold: !activeProduct.sold };
                    await onUpdatePost(updated);
                    setActiveProduct(updated);
                  }}
                  className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                >
                  {activeProduct.sold ? 'Mark as available' : 'Mark as sold'}
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleSave(key)}
                className="w-full h-11 rounded-xl bg-[#2a2c30] hover:bg-[#34373c] text-[#e8e9eb] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bookmark className={`w-4 h-4 ${saved ? 'fill-[#9fe08f] text-[#9fe08f]' : ''}`} />
                {saved ? 'Saved' : 'Save item'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 600, 0.72);
      setPhoto(dataUrl);
    } catch {
      setFormMsg('Could not read image.');
    }
  };

  const handleCreateListing = async () => {
    const v = Math.round(Number(price) * 100) / 100;
    if (!title.trim() || !category || !(v > 0 || category === 'Free')) {
      setFormMsg('Add a title, category and price.');
      return;
    }
    const ok = await onAddPost({
      listing: true,
      title: title.trim(),
      price: category === 'Free' ? 0 : v,
      category,
      town: town.trim(),
      about: about.trim(),
      photo,
      at: Date.now(),
    });
    setPhoto('');
    setTitle('');
    setCategory('');
    setPrice('');
    setTown('');
    setAbout('');
    setFormMsg(ok ? '' : 'Could not save on this device.');
    setMview('Your listings');
  };

  const everything = [...listings.filter((p) => !p.sold), ...SAMPLE_PRODUCTS];
  const visibleItems =
    mview === 'Saved'
      ? [...listings, ...SAMPLE_PRODUCTS].filter((p) => savedKeys.includes(getItemKey(p)))
      : mview === 'Explore'
        ? everything.filter((p) => !selectedCategory || p.category === selectedCategory)
        : listings;

  const filteredItems = visibleItems.filter((p) =>
    (p.title || '').toLowerCase().includes(search.toLowerCase())
  );

  const catQuery = search.toLowerCase();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(['Explore', 'Sell', 'Your listings', 'More'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setMview(tab);
              setSelectedCategory('');
              setSearch('');
            }}
            className={`h-10 px-4 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              mview === tab || (mview === 'Saved' && tab === 'More')
                ? 'bg-[#1f4a1a] text-[#9fe08f]'
                : 'text-[#b0b3b8] hover:bg-[#2a2c30]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {mview === 'More' ? (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#9aa0a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="What do you want to buy?"
              aria-label="What do you want to buy?"
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onComingSoon('Buy-and-sell groups')}
              className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#202124] text-left cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center text-[#9fe08f]">
                <Store className="w-5 h-5" />
              </span>
              <span className="text-sm font-medium text-[#e8e9eb]">Buy-and-sell groups</span>
            </button>

            <button
              type="button"
              onClick={() => onComingSoon('Sale events')}
              className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#202124] text-left cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center text-[#9fe08f]">
                <Tag className="w-5 h-5" />
              </span>
              <span className="text-sm font-medium text-[#e8e9eb]">Sale events</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMview('Saved');
                setSearch('');
              }}
              className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#202124] text-left cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center text-[#9fe08f]">
                <Bookmark className="w-5 h-5" />
              </span>
              <span className="text-sm font-medium text-[#e8e9eb]">Saved items</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[#e8e9eb] px-1">Top categories</h3>
            {TOP_CATEGORIES.filter((c) => c.name.toLowerCase().includes(catQuery)).map((c) => (
              <button
                key={`top-${c.name}`}
                type="button"
                onClick={() => {
                  setSelectedCategory(c.name);
                  setMview('Explore');
                  setSearch('');
                }}
                className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#202124] text-left cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center text-[#e8e9eb]">
                  <CategoryIcon iconKey={c.iconKey} className="w-5 h-5" />
                </span>
                <span className="text-sm font-medium text-[#e8e9eb]">{c.name}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[#e8e9eb] px-1">All categories</h3>
            {ALL_CATEGORIES.filter((c) => c.name.toLowerCase().includes(catQuery)).map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => {
                  setSelectedCategory(c.name);
                  setMview('Explore');
                  setSearch('');
                }}
                className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#202124] text-left cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[#2a2c30] flex items-center justify-center text-[#e8e9eb]">
                  <CategoryIcon iconKey={c.iconKey} className="w-5 h-5" />
                </span>
                <span className="text-sm font-medium text-[#e8e9eb]">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : mview === 'Sell' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Active listings', value: String(listings.filter((p) => !p.sold).length) },
              {
                label: 'Clicks on listings',
                value: String(listings.reduce((n, p) => n + (p.clicks || 0), 0)),
              },
              { label: 'Sold', value: String(listings.filter((p) => p.sold).length) },
              {
                label: 'Seller rating',
                value: (
                  <span className="inline-flex items-center gap-1.5">
                    0 <Star className="w-6 h-6 text-[#f5c542] fill-[#f5c542]" />
                  </span>
                ),
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-[#202124] rounded-2xl p-4 border border-[#34373c]/80"
              >
                <div className="text-3xl font-extrabold text-[#e8e9eb] tabular-nums">
                  {stat.value}
                </div>
                <p className="text-xs text-[#9aa0a6] mt-1">{stat.label}</p>
              </div>
            ))}
          </div>

          <div className="bg-[#202124] rounded-2xl p-4 border border-[#34373c]/80 space-y-3">
            <h3 className="text-base font-bold text-[#e8e9eb]">Create listing</h3>

            <label className="block">
              <span className="text-xs text-[#b0b3b8] block mb-1.5">Product photo</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="w-full text-xs text-[#b0b3b8] file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:bg-[#2a2c30] file:text-[#e8e9eb] file:font-medium hover:file:bg-[#34373c]"
              />
            </label>

            {photo && (
              <img
                src={photo}
                alt="Preview"
                className="w-32 h-32 rounded-xl object-cover border border-[#34373c]"
              />
            )}

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What are you selling?"
              className="w-full h-11 px-3.5 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Category"
              className="w-full h-11 px-3.5 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] focus:outline-none focus:border-[#6cc85a]"
            >
              <option value="">Choose a category</option>
              {ALL_CATEGORIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Price in US$"
              className="w-full h-11 px-3.5 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />

            <input
              type="text"
              value={town}
              onChange={(e) => setTown(e.target.value)}
              placeholder="Location"
              className="w-full h-11 px-3.5 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />

            <textarea
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Description"
              rows={3}
              className="w-full p-3.5 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />

            <button
              type="button"
              onClick={handleCreateListing}
              className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              List product
            </button>

            {formMsg && <p className="text-xs text-[#ffe9a0]">{formMsg}</p>}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {(selectedCategory || mview === 'Saved') && (
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#e8e9eb]">
                {selectedCategory || 'Saved items'}
              </h3>
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('')}
                  className="text-xs font-medium text-[#6cc85a] hover:underline cursor-pointer"
                >
                  Clear filter
                </button>
              )}
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-[#9aa0a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#2a2c30] border border-[#3d4147] text-sm text-[#e8e9eb] placeholder:text-[#9aa0a6] focus:outline-none focus:border-[#6cc85a]"
            />
          </div>

          {filteredItems.length === 0 ? (
            <p className="text-sm text-[#9aa0a6] py-6 text-center">No products found.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredItems.map((p) => (
                <button
                  key={getItemKey(p)}
                  type="button"
                  onClick={() => openProduct(p)}
                  className="bg-[#202124] rounded-2xl overflow-hidden text-left border border-[#34373c]/80 hover:border-[#6cc85a]/60 transition-colors cursor-pointer"
                >
                  <ProductThumb product={p} />
                  <div className="p-2.5">
                    <p className="text-sm font-semibold text-[#e8e9eb] truncate tabular-nums">
                      ${p.price} · {p.title}
                    </p>
                    <p className="text-xs text-[#9aa0a6] mt-0.5">
                      {p.sample ? 'Sample' : p.sold ? 'Sold' : 'Your listing'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
