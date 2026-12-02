import { useState, type KeyboardEvent } from 'react';
import SearchableDropdown from './SearchableDropdown';

export type SearchField = 'all' | 'name' | 'phone' | 'city' | 'address' | 'room';
export type SortOption = 'name-asc' | 'name-desc' | 'phone-asc' | 'city-asc' | 'recently-added';

export interface TenantSearchSuggestion {
  id: number;
  name: string;
  phone: string;
  roomNumber?: string;
  city: string;
}

interface TenantSearchFiltersProps {
  searchQuery: string;
  searchField: SearchField;
  sortBy: SortOption;
  suggestions: TenantSearchSuggestion[];
  onSearchQueryChange: (query: string) => void;
  onSearchFieldChange: (field: SearchField) => void;
  onSortByChange: (option: SortOption) => void;
  onClearSearch: () => void;
  onSelectSuggestion: (suggestion: TenantSearchSuggestion) => void;
}

const searchFieldOptions: { value: SearchField; label: string }[] = [
  { value: 'all', label: 'All Fields' },
  { value: 'name', label: 'Name' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'city', label: 'City' },
  { value: 'address', label: 'Address' },
  { value: 'room', label: 'Room Number' },
];

export default function TenantSearchFilters({
  searchQuery,
  searchField,
  sortBy,
  suggestions,
  onSearchQueryChange,
  onSearchFieldChange,
  onSortByChange,
  onClearSearch,
  onSelectSuggestion,
}: TenantSearchFiltersProps) {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const showSuggestionList = showSuggestions && suggestions.length > 0;

  const selectSuggestion = (suggestion: TenantSearchSuggestion) => {
    onSelectSuggestion(suggestion);
    setShowSuggestions(false);
    setActiveSuggestionIndex(-1);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setShowSuggestions(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    if (!suggestions.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setShowSuggestions(true);
      setActiveSuggestionIndex((current) => Math.min(current + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setShowSuggestions(true);
      setActiveSuggestionIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter' && showSuggestionList) {
      event.preventDefault();
      selectSuggestion(suggestions[activeSuggestionIndex >= 0 ? activeSuggestionIndex : 0]);
    }
  };

  return (
    <div className="search-section">
      <div className="search-container">
        <input
          type="text"
          placeholder={searchField === 'phone' ? 'Search phone numbers...' : 'Search tenants...'}
          value={searchQuery}
          onChange={(event) => {
            onSearchQueryChange(event.target.value);
            setShowSuggestions(Boolean(event.target.value.trim()));
            setActiveSuggestionIndex(-1);
          }}
          onFocus={() => {
            if (searchQuery.trim()) setShowSuggestions(true);
          }}
          onBlur={() => {
            window.setTimeout(() => setShowSuggestions(false), 120);
          }}
          onKeyDown={handleSearchKeyDown}
          className="search-input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showSuggestionList}
          aria-controls="tenant-search-suggestions"
          aria-activedescendant={
            showSuggestionList && activeSuggestionIndex >= 0
              ? `tenant-search-suggestion-${activeSuggestionIndex}`
              : undefined
          }
        />
        <span className="search-icon">🔍</span>
        {showSuggestionList && (
          <div
            id="tenant-search-suggestions"
            className="tenant-search-suggestions"
            role="listbox"
          >
            {suggestions.map((suggestion, index) => {
              const details = [
                suggestion.roomNumber ? `Room ${suggestion.roomNumber}` : '',
                suggestion.phone,
                suggestion.city,
              ].filter(Boolean).join(' · ');

              return (
                <button
                  type="button"
                  id={`tenant-search-suggestion-${index}`}
                  key={suggestion.id}
                  className={`tenant-search-suggestion ${activeSuggestionIndex === index ? 'active' : ''}`}
                  role="option"
                  aria-selected={activeSuggestionIndex === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectSuggestion(suggestion)}
                >
                  <span className="tenant-search-suggestion-avatar" aria-hidden="true">
                    {suggestion.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="tenant-search-suggestion-copy">
                    <strong>{suggestion.name}</strong>
                    <small>{details || 'Tenant profile'}</small>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="filter-container">
        <label htmlFor="search-field">Search by:</label>
        <SearchableDropdown
          value={searchField}
          onChange={(option) => onSearchFieldChange(option.id as SearchField)}
          options={searchFieldOptions.map(opt => ({ id: opt.value, label: opt.label }))}
          placeholder="Select field..."
        />
      </div>
      <div className="sort-container">
        <label htmlFor="sort-by">Sort by:</label>
        <SearchableDropdown
          value={sortBy}
          onChange={(option) => onSortByChange(option.id as SortOption)}
          options={[
            { id: 'name-asc', label: 'Name (A→Z)' },
            { id: 'name-desc', label: 'Name (Z→A)' },
            { id: 'phone-asc', label: 'Phone Number' },
            { id: 'city-asc', label: 'City' },
            { id: 'recently-added', label: 'Recently Added' }
          ]}
          placeholder="Select sort..."
        />
      </div>
      {searchQuery && (
        <button
          className="btn-secondary btn-clear"
          onClick={onClearSearch}
        >
          Clear Search
        </button>
      )}
    </div>
  );
}
