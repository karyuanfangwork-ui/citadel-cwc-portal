import React from 'react';
import { Link } from 'react-router-dom';
import type { CatalogueService } from '../../services/search.service';

export default function ServiceLink({ service, onSelect }: { service: CatalogueService; onSelect?: () => void }) {
  const { serviceCategory: category } = service;
  const desk = category.serviceDesk;
  // The wizard resolves this hint against the user's live category catalogue.
  return (
    <Link to={`/${desk.code.toLowerCase()}/${desk.id}/create/${category.id}?type=${encodeURIComponent(service.id)}`}
      onClick={onSelect} className="block break-words rounded-cwc-md border border-cwc-border bg-surface p-3 hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-brand-700">
      <span className="block font-semibold text-text-primary">{service.name}</span>
      <span className="text-sm text-text-secondary">{desk.name} · {category.name}</span>
    </Link>
  );
}
