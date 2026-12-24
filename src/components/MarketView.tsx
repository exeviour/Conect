import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Loader2,
  MessageCircle,
  Plus,
  Search,
  Star,
  Store,
  Tag,
  Trash2,
} from 'lucide-react';
import type { CloudListing, MarketViewMode, PublicProfile } from '../types';
import { ALL_CATEGORIES, TOP_CATEGORIES } from '../data/constants';
import {
  createCloudListing,
  deleteCloudListing,
  incrementListingClick,
  toggleBookmark,
  toggleListingSold,
} from '../services/firestore';
import { uploadMediaFile } from '../services/media';
import { getFriendlyError } from '../lib/firebase';
import { Avatar } from './Avatar';
import { CategoryIcon } from './IconMap';

interface MarketViewProps {
  me: PublicProfile;
  profilesMap: Record<string, PublicProfile>;
  listings: CloudListing[];
  savedListingIds: Set<string>;
  onMessageSeller: (sellerUid: string, productTitle: string) => void;
  onOpenUser: (uid: string) => void;
  onComingSoon: (name: string) => void;
}

function ProductThumb({ product }: { product: CloudListing }) {
  if (product.photoUrl) {
    return (
      <img
        src={product.photoUrl}
        alt={product.title}
        className="w-full aspect-square object-cover bg-[var(--c-raised)]"
      />
    );
  }
  const cat = ALL_CATEGORIES.find((c) => c.name === product.category);
  return (
    <div className="w-full aspect-square bg-[var(--c-raised)] flex items-center justify-center text-[var(--c-accent-text)]">
      <CategoryIcon iconKey={cat?.iconKey || 'package'} className="w-14 h-14" strokeWidth={1.5} />
    </div>
  );
}

export function MarketView({
  me,
  profilesMap,
  listings,
  savedListingIds,
  onMessageSeller,
  onOpenUser,
  onComingSoon,
}: MarketViewProps) {
  const [mview, setMview] = useState<MarketViewMode>('Explore');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [search, setSearch] = useState('');
  const [activeProductId, setActiveProductId] = useState<string | null>(null);

  // Create listing form state
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [town, setTown] = useState('');
  const [about, setAbout] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState('');

  const myListings = listings.filter((p) => p.sellerId === me.uid);
  const activeProduct = activeProductId
    ? listings.find((l) => l.id === activeProductId) || null
    : null;

  const openProduct = (item: CloudListing) => {
    setActiveProductId(item.id);
    if (item.sellerId !== me.uid) {
      void incrementListingClick(item.id);
    }
  };

  if (activeProduct) {
    const saved = savedListingIds.has(activeProduct.id);
    const isMine = activeProduct.sellerId === me.uid;
    const sellerProfile = profilesMap[activeProduct.sellerId];
    const sellerName = sellerProfile?.displayName || activeProduct.sellerName;
    const sellerAvatar = sellerProfile?.avatarUrl || activeProduct.sellerAvatar;

    return (
      <div className="space-y-3.5">
        <button
          type="button"
          onClick={() => setActiveProductId(null)}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-sm font-medium text-[var(--c-text)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="bg-[var(--c-surface)] rounded-2xl overflow-hidden border border-[var(--c-line)]/80">
          <ProductThumb product={activeProduct} />
          <div className="p-4 space-y-3">
            <div>
              <h2 className="text-xl font-bold text-[var(--c-text)]">{activeProduct.title}</h2>
              <p className="text-2xl font-extrabold text-[var(--c-accent-text)] tabular-nums mt-1">
                {activeProduct.price === 0 ? 'Free' : `$${activeProduct.price.toFixed(2)}`}
              </p>
              <p className="text-xs text-[var(--c-text-dim)] mt-1">
                {[activeProduct.category, activeProduct.town, activeProduct.sold ? 'Sold' : 'Available']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onOpenUser(activeProduct.sellerId)}
              className="flex items-center gap-2.5 p-2 -mx-2 rounded-xl hover:bg-[var(--c-raised)] transition-colors w-full text-left cursor-pointer"
            >
              <Avatar name={sellerName} src={sellerAvatar} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--c-text)] truncate">{sellerName}</p>
                <p className="text-xs text-[var(--c-text-dim)]">Seller profile</p>
              </div>
            </button>

            {activeProduct.about && (
              <p className="text-sm text-[var(--c-text-soft)] leading-relaxed whitespace-pre-wrap break-words">
                {activeProduct.about}
              </p>
            )}

            <div className="space-y-2 pt-2">
              {!isMine ? (
                <button
                  type="button"
                  onClick={() => onMessageSeller(activeProduct.sellerId, activeProduct.title)}
                  className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  Message seller
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleListingSold(activeProduct.id, !activeProduct.sold)}
                    className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] text-white text-sm font-semibold cursor-pointer"
                  >
                    {activeProduct.sold ? 'Mark as available' : 'Mark as sold'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCloudListing(activeProduct.id);
                      setActiveProductId(null);
                    }}
                    className="w-full h-11 rounded-xl bg-[#3a1f1f] hover:bg-[var(--c-danger-bg)] text-[var(--c-danger-text)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete listing
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => void toggleBookmark(me.uid, 'listing', activeProduct.id, saved)}
                className="w-full h-11 rounded-xl bg-[var(--c-raised)] hover:bg-[var(--c-line)] text-[var(--c-text)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bookmark className={`w-4 h-4 ${saved ? 'fill-[var(--c-accent-text)] text-[var(--c-accent-text)]' : ''}`} />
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
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setFormMsg('');
    try {
      const uploaded = await uploadMediaFile(me.uid, 'listings', file);
      setPhotoUrl(uploaded.url);
    } catch (err) {
      setFormMsg(getFriendlyError(err, 'Could not upload photo.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCreateListing = async () => {
    const v = Math.round(Number(price) * 100) / 100;
    if (!title.trim() || !category || !(v > 0 || category === 'Free')) {
      setFormMsg('Add a title, category and price.');
      return;
    }
    setSubmitting(true);
    setFormMsg('');
    try {
      await createCloudListing({
        seller: me,
        title,
        price: category === 'Free' ? 0 : v,
        category,
        town,
        about,
        photoUrl,
      });
      setPhotoUrl('');
      setTitle('');
      setCategory('');
      setPrice('');
      setTown('');
      setAbout('');
      setMview('Your listings');
    } catch (err) {
      setFormMsg(getFriendlyError(err, 'Could not publish listing.'));
    } finally {
      setSubmitting(false);
    }
  };

  const visibleItems =
    mview === 'Saved'
      ? listings.filter((p) => savedListingIds.has(p.id))
      : mview === 'Your listings'
        ? myListings
        : listings
            .filter((p) => !p.sold)
            .filter((p) => !selectedCategory || p.category === selectedCategory);

  const filteredItems = visibleItems.filter((p) =>
    p.title.toLowerCase().includes(search.toLowerCase())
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
                ? 'bg-[var(--c-accent-soft2)] text-[var(--c-accent-text)]'
                : 'text-[var(--c-text-muted)] hover:bg-[var(--c-raised)]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {mview === 'More' ? (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--c-text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="What do you want to buy?"
              aria-label="What do you want to buy?"
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onComingSoon('Buy-and-sell groups')}
              className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[var(--c-surface)] text-left cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[var(--c-raised)] flex items-center justify-center text-[var(--c-accent-text)]">
                <Store className="w-5 h-5" />
              </span>
              <span className="text-sm font-medium text-[var(--c-text)]">Buy-and-sell groups</span>
            </button>

            <button
              type="button"
              onClick={() => onComingSoon('Sale events')}
              className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[var(--c-surface)] text-left cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[var(--c-raised)] flex items-center justify-center text-[var(--c-accent-text)]">
                <Tag className="w-5 h-5" />
              </span>
              <span className="text-sm font-medium text-[var(--c-text)]">Sale events</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMview('Saved');
                setSearch('');
              }}
              className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[var(--c-surface)] text-left cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[var(--c-raised)] flex items-center justify-center text-[var(--c-accent-text)]">
                <Bookmark className="w-5 h-5" />
              </span>
              <span className="text-sm font-medium text-[var(--c-text)]">Saved items</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--c-text)] px-1">Top categories</h3>
            {TOP_CATEGORIES.filter((c) => c.name.toLowerCase().includes(catQuery)).map((c) => (
              <button
                key={`top-${c.name}`}
                type="button"
                onClick={() => {
                  setSelectedCategory(c.name);
                  setMview('Explore');
                  setSearch('');
                }}
                className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[var(--c-surface)] text-left cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[var(--c-raised)] flex items-center justify-center text-[var(--c-text)]">
                  <CategoryIcon iconKey={c.iconKey} className="w-5 h-5" />
                </span>
                <span className="text-sm font-medium text-[var(--c-text)]">{c.name}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--c-text)] px-1">All categories</h3>
            {ALL_CATEGORIES.filter((c) => c.name.toLowerCase().includes(catQuery)).map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => {
                  setSelectedCategory(c.name);
                  setMview('Explore');
                  setSearch('');
                }}
                className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[var(--c-surface)] text-left cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[var(--c-raised)] flex items-center justify-center text-[var(--c-text)]">
                  <CategoryIcon iconKey={c.iconKey} className="w-5 h-5" />
                </span>
                <span className="text-sm font-medium text-[var(--c-text)]">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : mview === 'Sell' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Active listings', value: String(myListings.filter((p) => !p.sold).length) },
              {
                label: 'Views on listings',
                value: String(myListings.reduce((n, p) => n + p.clicksCount, 0)),
              },
              { label: 'Sold', value: String(myListings.filter((p) => p.sold).length) },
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
                className="bg-[var(--c-surface)] rounded-2xl p-4 border border-[var(--c-line)]/80"
              >
                <div className="text-3xl font-extrabold text-[var(--c-text)] tabular-nums">
                  {stat.value}
                </div>
                <p className="text-xs text-[var(--c-text-dim)] mt-1">{stat.label}</p>
              </div>
            ))}
          </div>

          <div className="bg-[var(--c-surface)] rounded-2xl p-4 border border-[var(--c-line)]/80 space-y-3">
            <h3 className="text-base font-bold text-[var(--c-text)]">Create listing</h3>

            <label className="block">
              <span className="text-xs text-[var(--c-text-muted)] block mb-1.5">
                Product photo {uploadingPhoto ? '(Uploading...)' : ''}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingPhoto}
                onChange={handlePhotoChange}
                className="w-full text-xs text-[var(--c-text-muted)] file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:bg-[var(--c-raised)] file:text-[var(--c-text)] file:font-medium hover:file:bg-[var(--c-line)]"
              />
            </label>

            {photoUrl && (
              <img
                src={photoUrl}
                alt="Preview"
                className="w-32 h-32 rounded-xl object-cover border border-[var(--c-line)]"
              />
            )}

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What are you selling?"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Category"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] focus:outline-none focus:border-[var(--c-accent-bright)]"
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
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />

            <input
              type="text"
              value={town}
              onChange={(e) => setTown(e.target.value)}
              placeholder="Location"
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />

            <textarea
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Description"
              rows={3}
              className="w-full p-3.5 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />

            <button
              type="button"
              disabled={submitting || uploadingPhoto}
              onClick={() => void handleCreateListing()}
              className="w-full h-11 rounded-xl bg-[#1c7c0f] hover:bg-[#229613] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              {submitting ? 'Publishing...' : 'List product'}
            </button>

            {formMsg && <p className="text-xs text-[var(--c-warn-text)]">{formMsg}</p>}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {(selectedCategory || mview === 'Saved') && (
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--c-text)]">
                {selectedCategory || 'Saved items'}
              </h3>
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('')}
                  className="text-xs font-medium text-[var(--c-accent-bright)] hover:underline cursor-pointer"
                >
                  Clear filter
                </button>
              )}
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-[var(--c-text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[var(--c-raised)] border border-[var(--c-line-input)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-dim)] focus:outline-none focus:border-[var(--c-accent-bright)]"
            />
          </div>

          {filteredItems.length === 0 ? (
            <p className="text-sm text-[var(--c-text-dim)] py-6 text-center">
              {mview === 'Your listings'
                ? 'You have not listed anything yet.'
                : 'No products found yet. Be the first to sell something!'}
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredItems.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openProduct(p)}
                  className="bg-[var(--c-surface)] rounded-2xl overflow-hidden text-left border border-[var(--c-line)]/80 hover:border-[var(--c-accent-bright)]/60 transition-colors cursor-pointer"
                >
                  <ProductThumb product={p} />
                  <div className="p-2.5">
                    <p className="text-sm font-semibold text-[var(--c-text)] truncate tabular-nums">
                      {p.price === 0 ? 'Free' : `$${p.price}`} · {p.title}
                    </p>
                    <p className="text-xs text-[var(--c-text-dim)] mt-0.5 truncate">
                      {p.sold ? 'Sold' : p.sellerId === me.uid ? 'Your listing' : p.sellerName}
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
