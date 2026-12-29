import { useState, useEffect, useMemo, useRef } from 'react';
import { apiService } from '../api';
import SearchableDropdown from './SearchableDropdown';
import LoadingSpinner from './LoadingSpinner';
import './ManagementStyles.css';

interface Transaction {
  id: number;
  description: string;
  transactionTypeId: number;
  transactionDate: string;
  createdDate: string;
  updatedDate?: string;
  amount: number;
  occupancyId?: number;
  transactionType?: {
    id: number;
    transactionType: string;
  };
}

interface TransactionType {
  id: number;
  transactionType: string;
}

interface TransactionManagementProps {
  incomeOnly?: boolean;
  preselectedRoomNumber?: string | null;
  preselectedOccupancyId?: number | null;
  selectedMonth?: string | null;
}

type TransactionTab = 'transactions' | 'yearly-expenses' | 'monthly-expenses' | 'day-wise-expenses';

interface ExpensePieSlice {
  label: string;
  value: number;
  color: string;
  percentage: number;
  startAngle: number;
  endAngle: number;
  date?: string;
  breakdown?: Array<{ label: string; value: number }>;
}

const EXPENSE_PIE_COLORS = ['#0f766e', '#2563eb', '#dc2626', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04'];

const evaluateCalculatorExpression = (expression: string): number => {
  const tokens = expression.match(/(?:\d+\.?\d*|\.\d+|[+\-*/])/g) || [];
  if (!tokens.length || tokens.join('') !== expression) {
    throw new Error('Enter a valid calculation.');
  }

  let position = 0;
  const parseFactor = (): number => {
    let sign = 1;
    while (tokens[position] === '+' || tokens[position] === '-') {
      if (tokens[position] === '-') sign *= -1;
      position += 1;
    }

    const token = tokens[position];
    if (!token || !/^(?:\d+\.?\d*|\.\d+)$/.test(token)) {
      throw new Error('Enter a valid calculation.');
    }

    position += 1;
    return sign * Number(token);
  };

  const parseTerm = (): number => {
    let value = parseFactor();
    while (tokens[position] === '*' || tokens[position] === '/') {
      const operator = tokens[position];
      position += 1;
      const nextValue = parseFactor();
      if (operator === '/' && nextValue === 0) {
        throw new Error('Cannot divide by zero.');
      }
      value = operator === '*' ? value * nextValue : value / nextValue;
    }
    return value;
  };

  const parseExpression = (): number => {
    let value = parseTerm();
    while (tokens[position] === '+' || tokens[position] === '-') {
      const operator = tokens[position];
      position += 1;
      const nextValue = parseTerm();
      value = operator === '+' ? value + nextValue : value - nextValue;
    }
    return value;
  };

  const result = parseExpression();
  if (position !== tokens.length || !Number.isFinite(result)) {
    throw new Error('Enter a valid calculation.');
  }
  return result;
};

export default function TransactionManagement({
  incomeOnly = false,
  preselectedRoomNumber = null,
  preselectedOccupancyId = null,
  selectedMonth = null
}: TransactionManagementProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transactionTypes, setTransactionTypes] = useState<TransactionType[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const formContainerRef = useRef<HTMLDivElement>(null);
  const descriptionInputRef = useRef<HTMLTextAreaElement>(null);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [calculatorExpression, setCalculatorExpression] = useState('');
  const [calculatorError, setCalculatorError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date-desc' | 'amount-desc' | 'amount-asc'>('date-desc');
  const [viewMode, setViewMode] = useState<'list' | 'category'>('category');
  const [activeTab, setActiveTab] = useState<TransactionTab>('transactions');
  const [selectedExpenseYear, setSelectedExpenseYear] = useState<string>('all');
  const [selectedMonthlyExpenseYear, setSelectedMonthlyExpenseYear] = useState<string>(String(new Date().getFullYear()));
  const [selectedDailyExpenseDate, setSelectedDailyExpenseDate] = useState<string | null>(null);
  const [showDailyExpenseTooltip, setShowDailyExpenseTooltip] = useState(false);
  const [dailyExpenseTooltipPosition, setDailyExpenseTooltipPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const isExpenseType = (transactionType?: string): boolean => {
    const normalized = String(transactionType || '').trim().toLowerCase();
    return normalized.includes('expense') && normalized !== 'cashdep';
  };

  const formatAmount = (value: number, fractionDigits: number = 2): string => {
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    }).format(Number(value) || 0);
  };

  // Helper to format date as YYYY-MM-DD using local date (no timezone conversion)
  const formatLocalDate = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [selectedDailyExpenseMonth, setSelectedDailyExpenseMonth] = useState<string>(formatLocalDate(new Date()).slice(0, 7));

  const normalizeRoomSearchValue = (value?: string | number | null): string => {
    const normalized = String(value ?? '').trim();
    return normalized.replace(/^0+(?=\d)/, '').toLowerCase();
  };

  const getRoomNumberWithoutBed = (value?: string | null): string => {
    const roomNumber = String(value ?? '').trim().replace(/\s+\d+\s*\/\s*\d+$/, '');
    return roomNumber.split('/')[0].trim();
  };

  const normalizePreselectedRoomSearchValue = (value?: string | null): string =>
    normalizeRoomSearchValue(getRoomNumberWithoutBed(value));

  // Get the date range for a selected month, defaulting to the current month
  const getMonthDateRange = (monthValue?: string | null) => {
    const activeMonth = monthValue || formatLocalDate(new Date()).slice(0, 7);
    const [yearText, monthText] = activeMonth.split('-');
    const year = Number(yearText);
    const monthIndex = Number(monthText) - 1;

    if (!year || Number.isNaN(monthIndex) || monthIndex < 0 || monthIndex > 11) {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return {
        startDate: formatLocalDate(firstDay),
        endDate: formatLocalDate(lastDay)
      };
    }

    const firstDay = new Date(year, monthIndex, 1);
    const lastDay = new Date(year, monthIndex + 1, 0);
    return {
      startDate: formatLocalDate(firstDay),
      endDate: formatLocalDate(lastDay)
    };
  };

  const monthDates = getMonthDateRange(selectedMonth);
  const [dateRange, setDateRange] = useState({
    startDate: monthDates.startDate,
    endDate: monthDates.endDate
  });

  useEffect(() => {
    const nextRange = getMonthDateRange(selectedMonth);
    setDateRange(nextRange);
  }, [selectedMonth]);

  const [formData, setFormData] = useState({
    description: '',
    transactionTypeId: 0,
    transactionDate: formatLocalDate(new Date()),
    amount: 0,
    occupancyId: ''
  });

  // Fetch transactions
  const fetchTransactions = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await apiService.getTransactions();
      setTransactions(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch transactions');
    } finally {
      setLoading(false);
    }
  };

  // Fetch transaction types
  const fetchTransactionTypes = async () => {
    try {
      const response = await apiService.getTransactionTypes();
      setTransactionTypes(response.data);
    } catch (err) {
      console.error('Failed to fetch transaction types:', err);
    }
  };

  useEffect(() => {
    fetchTransactions();
    fetchTransactionTypes();
  }, []);

  useEffect(() => {
    if (preselectedRoomNumber) {
      setSearchQuery(getRoomNumberWithoutBed(preselectedRoomNumber));
    }
  }, [preselectedRoomNumber]);

  useEffect(() => {
    if (showForm) {
      formContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      descriptionInputRef.current?.focus({ preventScroll: true });
    } else {
      setCalculatorOpen(false);
    }
  }, [showForm, editingTransaction]);

  // Handle form submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      const dataToSubmit = {
        ...formData,
        transactionTypeId: parseInt(formData.transactionTypeId.toString()),
        occupancyId: formData.occupancyId ? parseInt(formData.occupancyId.toString()) : null
      };

      if (editingTransaction) {
        await apiService.updateTransaction(editingTransaction.id, dataToSubmit);
        setSuccessMessage('Transaction updated successfully!');
      } else {
        await apiService.createTransaction(dataToSubmit);
        setSuccessMessage('Transaction created successfully!');
      }

      setShowForm(false);
      setEditingTransaction(null);
      setFormData({
        description: '',
        transactionTypeId: 0,
        transactionDate: formatLocalDate(new Date()),
        amount: 0,
        occupancyId: ''
      });
      fetchTransactions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transaction');
    } finally {
      setLoading(false);
    }
  };

  // Delete transaction
  const handleDelete = async (id: number) => {
    try {
      setLoading(true);
      await apiService.deleteTransaction(id);
      setSuccessMessage('Transaction deleted successfully!');
      setShowDeleteConfirm(null);
      fetchTransactions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete transaction');
    } finally {
      setLoading(false);
    }
  };

  // Edit transaction
  const handleEdit = (transaction: Transaction) => {
    setEditingTransaction(transaction);
    setFormData({
      description: transaction.description,
      transactionTypeId: transaction.transactionTypeId,
      transactionDate: transaction.transactionDate.split('T')[0],
      amount: transaction.amount,
      occupancyId: transaction.occupancyId?.toString() || ''
    });
    setShowForm(true);
  };

  const handleCalculatorKey = (key: string) => {
    setCalculatorError(null);
    setCalculatorExpression((current) => key === 'clear' ? '' : key === 'backspace' ? current.slice(0, -1) : `${current}${key}`);
  };

  const handleCalculatorEquals = () => {
    try {
      const result = evaluateCalculatorExpression(calculatorExpression);
      const roundedAmount = Number(result.toFixed(2));
      setFormData((current) => ({ ...current, amount: roundedAmount }));
      setCalculatorExpression(String(roundedAmount));
      setCalculatorError(null);
      setCalculatorOpen(false);
    } catch (error) {
      setCalculatorError(error instanceof Error ? error.message : 'Unable to calculate this expression.');
    }
  };

  // Filter and sort transactions
  const filteredTransactions = transactions.filter(t => {
    const transactionDate = new Date(t.transactionDate);
    const startDate = new Date(dateRange.startDate);
    const endDate = new Date(dateRange.endDate);
    const isIncome = t.transactionType?.transactionType?.trim().toLowerCase() === 'income';
    const roomSearchValue = normalizePreselectedRoomSearchValue(preselectedRoomNumber) || normalizeRoomSearchValue(searchQuery);
    const descriptionText = t.description.toLowerCase();
    const matchesRoomFilter =
      !roomSearchValue ||
      descriptionText.includes(roomSearchValue) ||
      (preselectedOccupancyId != null && t.occupancyId === preselectedOccupancyId);

    return transactionDate >= startDate &&
           transactionDate <= endDate &&
           (!incomeOnly || isIncome) &&
           matchesRoomFilter &&
           (!searchQuery.trim() || descriptionText.includes(normalizeRoomSearchValue(searchQuery)));
  }).sort((a, b) => {
    switch (sortBy) {
      case 'date-desc':
        return new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime();
      case 'amount-desc':
        return b.amount - a.amount;
      case 'amount-asc':
        return a.amount - b.amount;
      default:
        return 0;
    }
  });

  const transactionSummary = useMemo(() => {
    const income = filteredTransactions
      .filter(transaction => transaction.transactionType?.transactionType?.trim().toLowerCase() === 'income')
      .reduce((total, transaction) => total + (Number(transaction.amount) || 0), 0);
    const expenses = filteredTransactions
      .filter(transaction => isExpenseType(transaction.transactionType?.transactionType))
      .reduce((total, transaction) => total + (Number(transaction.amount) || 0), 0);
    return {
      count: filteredTransactions.length,
      income,
      expenses,
      net: income - expenses
    };
  }, [filteredTransactions, transactions]);

  const getCategoryTotalBadgeClassName = (transactionType: string) => {
    const normalizedType = transactionType.trim().toLowerCase();

    if (normalizedType === 'income') {
      return 'stat-badge total income-total';
    }

    if (normalizedType === 'expense') {
      return 'stat-badge total expense-total';
    }

    return 'stat-badge total';
  };

  const getTransactionAmountClassName = (transactionType?: string): string => {
    const normalizedType = String(transactionType || '').trim().toLowerCase();

    if (normalizedType === 'income') {
      return 'text-right transaction-amount income';
    }

    if (isExpenseType(normalizedType)) {
      return 'text-right transaction-amount expense';
    }

    return 'text-right transaction-amount';
  };

  const getTransactionTypeIcon = (transactionType?: string) => {
    const normalizedType = String(transactionType || '').trim().toLowerCase();
    const iconType = normalizedType === 'income'
      ? 'income'
      : normalizedType === 'cashdep' || normalizedType === 'cash deposit'
        ? 'salary'
        : isExpenseType(normalizedType)
          ? 'expense'
          : null;

    if (!iconType) return null;

    return (
      <svg
        className={`transaction-type-row-icon ${iconType}`}
        xmlns="http://www.w3.org/2000/svg"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {iconType === 'income' && (
          <>
            <rect x="3" y="6" width="18" height="12" rx="2" />
            <circle cx="12" cy="12" r="2.5" />
            <path d="M7 10h.01M17 14h.01" />
          </>
        )}
        {iconType === 'expense' && (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v10M8 13l4 4 4-4" />
          </>
        )}
        {iconType === 'salary' && (
          <>
            <rect x="3" y="7" width="18" height="13" rx="2" />
            <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2" />
          </>
        )}
      </svg>
    );
  };

  const getTransactionTypeOptionIcon = (transactionType: string): string => {
    const normalizedType = transactionType.trim().toLowerCase();
    if (normalizedType === 'income') return '💵';
    if (normalizedType === 'cashdep' || normalizedType === 'cash deposit') return '💼';
    if (isExpenseType(normalizedType)) return '📉';
    return '';
  };

  const yearlyExpenseReport = useMemo(() => {
    const expenseTransactions = transactions.filter((t) => isExpenseType(t.transactionType?.transactionType));
    if (expenseTransactions.length === 0) return [] as Array<{
      year: number;
      periodLabel: string;
      transactionCount: number;
      totalExpense: number;
    }>;

    const today = new Date();
    today.setHours(23, 59, 59, 999);
    const currentYear = today.getFullYear();

    const yearsWithData = expenseTransactions
      .map((t) => new Date(t.transactionDate).getFullYear())
      .filter((year) => !Number.isNaN(year));

    const minYear = Math.min(...yearsWithData);
    const allYears = Array.from({ length: currentYear - minYear + 1 }, (_, index) => currentYear - index);

    return allYears.map((year) => {
      const periodStart = new Date(year, 0, 1, 0, 0, 0, 0);
      const periodEnd = year === currentYear
        ? new Date(today)
        : new Date(year, 11, 31, 23, 59, 59, 999);

      const inPeriod = expenseTransactions.filter((t) => {
        const transactionDate = new Date(t.transactionDate);
        return transactionDate >= periodStart && transactionDate <= periodEnd;
      });

      const totalExpense = inPeriod.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      const periodLabel = year === currentYear
        ? `Jan 1 - ${today.toLocaleDateString()}`
        : 'Jan 1 - Dec 31';

      return {
        year,
        periodLabel,
        transactionCount: inPeriod.length,
        totalExpense
      };
    });
  }, [transactions]);

  const expenseTransactions = useMemo(
    () => transactions.filter((t) => isExpenseType(t.transactionType?.transactionType)),
    [transactions]
  );

  const expenseYearOptions = useMemo(() => {
    return yearlyExpenseReport.map((row) => String(row.year));
  }, [yearlyExpenseReport]);

  const filteredYearlyExpenseReport = useMemo(() => {
    if (selectedExpenseYear === 'all') return yearlyExpenseReport;
    return yearlyExpenseReport.filter((row) => String(row.year) === selectedExpenseYear);
  }, [yearlyExpenseReport, selectedExpenseYear]);

  const monthlyExpenseReport = useMemo(() => {
    const selectedYear = Number(selectedMonthlyExpenseYear);
    if (Number.isNaN(selectedYear)) return [];

    return Array.from({ length: 12 }, (_, monthIndex) => {
      const monthlyTransactions = expenseTransactions.filter((transaction) => {
        const transactionDate = new Date(transaction.transactionDate);
        return transactionDate.getFullYear() === selectedYear && transactionDate.getMonth() === monthIndex;
      });
      const totalExpense = monthlyTransactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);

      return {
        monthIndex,
        month: new Date(selectedYear, monthIndex, 1).toLocaleDateString('en-IN', { month: 'long' }),
        transactionCount: monthlyTransactions.length,
        totalExpense
      };
    });
  }, [expenseTransactions, selectedMonthlyExpenseYear]);

  const monthlyExpensePieSlices = useMemo((): ExpensePieSlice[] => {
    const source = monthlyExpenseReport
      .filter((row) => row.totalExpense > 0)
      .map((row) => ({ label: row.month, value: row.totalExpense }));
    const total = source.reduce((sum, item) => sum + item.value, 0);
    let angle = -90;

    return source.map((item, index) => {
      const percentage = (item.value / total) * 100;
      const sweep = (percentage / 100) * 360;
      const slice: ExpensePieSlice = {
        label: item.label,
        value: item.value,
        color: EXPENSE_PIE_COLORS[index % EXPENSE_PIE_COLORS.length],
        percentage,
        startAngle: angle,
        endAngle: angle + sweep
      };
      angle += sweep;
      return slice;
    });
  }, [monthlyExpenseReport]);

  const monthlyExpenseTotal = useMemo(
    () => monthlyExpenseReport.reduce((sum, row) => sum + row.totalExpense, 0),
    [monthlyExpenseReport]
  );

  const dailyExpenseReport = useMemo(() => {
    const [yearText, monthText] = selectedDailyExpenseMonth.split('-');
    const year = Number(yearText);
    const monthIndex = Number(monthText) - 1;

    if (!selectedDailyExpenseMonth || Number.isNaN(year) || Number.isNaN(monthIndex) || monthIndex < 0 || monthIndex > 11) {
      return [] as Array<{
        date: string;
        day: number;
        label: string;
        transactionCount: number;
        totalExpense: number;
      }>;
    }

    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    return Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1;
      const date = new Date(year, monthIndex, day);
      const dailyTransactions = expenseTransactions.filter((transaction) => {
        const transactionDate = new Date(transaction.transactionDate);
        return transactionDate.getFullYear() === year &&
          transactionDate.getMonth() === monthIndex &&
          transactionDate.getDate() === day;
      });

      const totalExpense = dailyTransactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);

      return {
        date: formatLocalDate(date),
        day,
        label: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        transactionCount: dailyTransactions.length,
        totalExpense
      };
    });
  }, [expenseTransactions, selectedDailyExpenseMonth]);

  const dailyExpenseTotal = useMemo(
    () => dailyExpenseReport.reduce((sum, row) => sum + row.totalExpense, 0),
    [dailyExpenseReport]
  );

  const dailyExpensePieSlices = useMemo((): ExpensePieSlice[] => {
    const source = dailyExpenseReport
      .filter((row) => row.totalExpense > 0)
      .map((row) => ({ date: row.date, label: row.label, value: row.totalExpense }))
      .sort((left, right) => right.value - left.value);

    if (!source.length) return [];

    const total = source.reduce((sum, item) => sum + item.value, 0);
    let angle = -90;

    return source.map((item, index) => {
      const percentage = total > 0 ? (item.value / total) * 100 : 0;
      const sweep = (percentage / 100) * 360;
      const slice: ExpensePieSlice = {
        label: item.label,
        value: item.value,
        color: EXPENSE_PIE_COLORS[index % EXPENSE_PIE_COLORS.length],
        percentage,
        startAngle: angle,
        endAngle: angle + sweep,
        date: item.date
      };
      angle += sweep;
      return slice;
    });
  }, [dailyExpenseReport]);

  const dailyExpensePieTotal = useMemo(
    () => dailyExpensePieSlices.reduce((sum, slice) => sum + slice.value, 0),
    [dailyExpensePieSlices]
  );

  const selectedDailyTransactions = useMemo(() => {
    if (!selectedDailyExpenseDate) return [] as Transaction[];
    return [...expenseTransactions]
      .filter((transaction) => formatLocalDate(new Date(transaction.transactionDate)) === selectedDailyExpenseDate)
      .sort((left, right) => new Date(right.transactionDate).getTime() - new Date(left.transactionDate).getTime());
  }, [expenseTransactions, selectedDailyExpenseDate]);

  const dailyExpenseDescriptionBreakdown = useMemo(() => {
    const [yearText, monthText] = selectedDailyExpenseMonth.split('-');
    const year = Number(yearText);
    const monthIndex = Number(monthText) - 1;

    if (!selectedDailyExpenseMonth || Number.isNaN(year) || Number.isNaN(monthIndex) || monthIndex < 0 || monthIndex > 11) {
      return [] as Array<{
        date: string;
        label: string;
        description: string;
        total: number;
        count: number;
      }>;
    }

    const dateMap = new Map<string, Map<string, { description: string; total: number; count: number }>>();

    expenseTransactions.forEach((transaction) => {
      const transactionDate = new Date(transaction.transactionDate);
      if (transactionDate.getFullYear() !== year || transactionDate.getMonth() !== monthIndex) {
        return;
      }

      const dateKey = formatLocalDate(transactionDate);
      const description = String(transaction.description || '').trim() || 'Uncategorized';

      if (!dateMap.has(dateKey)) {
        dateMap.set(dateKey, new Map());
      }

      const perDateMap = dateMap.get(dateKey)!;
      const existing = perDateMap.get(description) || { description, total: 0, count: 0 };
      existing.total += Number(transaction.amount) || 0;
      existing.count += 1;
      perDateMap.set(description, existing);
    });

    return Array.from(dateMap.entries())
      .sort(([left], [right]) => new Date(left).getTime() - new Date(right).getTime())
      .flatMap(([date, descriptionMap]) =>
        Array.from(descriptionMap.values())
          .sort((left, right) => right.total - left.total)
          .map((entry) => ({
            date,
            label: new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
            description: entry.description,
            total: entry.total,
            count: entry.count
          }))
      );
  }, [expenseTransactions, selectedDailyExpenseMonth]);

  const expensePieSlices = useMemo((): ExpensePieSlice[] => {
    const source = filteredYearlyExpenseReport
      .filter((row) => row.totalExpense > 0)
      .map((row) => ({ label: String(row.year), value: row.totalExpense }))
      .sort((left, right) => right.value - left.value);

    if (!source.length) return [];

    const total = source.reduce((sum, item) => sum + item.value, 0);

    let angle = -90;
    return source.map((item, index) => {
      const percentage = (item.value / total) * 100;
      const sweep = (percentage / 100) * 360;
      const slice: ExpensePieSlice = {
        label: item.label,
        value: item.value,
        color: EXPENSE_PIE_COLORS[index % EXPENSE_PIE_COLORS.length],
        percentage,
        startAngle: angle,
        endAngle: angle + sweep
      };
      angle += sweep;
      return slice;
    });
  }, [filteredYearlyExpenseReport]);

  const expensePieTotal = useMemo(
    () => expensePieSlices.reduce((sum, slice) => sum + slice.value, 0),
    [expensePieSlices]
  );

  const yearlyExpenseCategoryCharts = useMemo(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    const currentYear = today.getFullYear();

    return filteredYearlyExpenseReport.map((yearRow) => {
      const year = yearRow.year;
      const periodStart = new Date(year, 0, 1, 0, 0, 0, 0);
      const periodEnd = year === currentYear
        ? new Date(today)
        : new Date(year, 11, 31, 23, 59, 59, 999);

      const categoryMap = new Map<string, number>();

      expenseTransactions.forEach((transaction) => {
        const transactionDate = new Date(transaction.transactionDate);
        if (transactionDate < periodStart || transactionDate > periodEnd) return;

        const category = String(transaction.description || '').trim() || 'Uncategorized';
        categoryMap.set(category, (categoryMap.get(category) || 0) + (Number(transaction.amount) || 0));
      });

      const source = [...categoryMap.entries()]
        .map(([label, value]) => ({ label, value }))
        .filter((item) => item.value > 0)
        .sort((left, right) => right.value - left.value);

      const total = source.reduce((sum, item) => sum + item.value, 0);

      let angle = -90;
      const slices: ExpensePieSlice[] = source.map((item, index) => {
        const percentage = total > 0 ? (item.value / total) * 100 : 0;
        const sweep = (percentage / 100) * 360;
        const slice: ExpensePieSlice = {
          label: item.label,
          value: item.value,
          color: EXPENSE_PIE_COLORS[index % EXPENSE_PIE_COLORS.length],
          percentage,
          startAngle: angle,
          endAngle: angle + sweep
        };
        angle += sweep;
        return slice;
      });

      return {
        year,
        periodLabel: yearRow.periodLabel,
        total,
        slices
      };
    });
  }, [expenseTransactions, filteredYearlyExpenseReport]);

  const polarToCartesian = (centerX: number, centerY: number, radius: number, angleDeg: number) => {
    const angleRad = ((angleDeg - 90) * Math.PI) / 180;
    return { x: centerX + radius * Math.cos(angleRad), y: centerY + radius * Math.sin(angleRad) };
  };

  const describePieArc = (centerX: number, centerY: number, radius: number, startAngle: number, endAngle: number) => {
    const start = polarToCartesian(centerX, centerY, radius, endAngle);
    const end = polarToCartesian(centerX, centerY, radius, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
    return `M ${centerX} ${centerY} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
  };

  return (
    <div className="management-container transactions-container">
      <header className="transactions-header">
        <div className="transactions-header-copy">
          <span className="transactions-eyebrow">FINANCIAL OPERATIONS</span>
          <h2>Transactions</h2>
          <p>Record income and expenses, review balances, and monitor period performance.</p>
        </div>
        {!incomeOnly && (incomeOnly || activeTab === 'transactions') && (
          <button
            type="button"
            className="transactions-add-button"
            onClick={() => {
              setEditingTransaction(null);
              setFormData({
                description: '',
                transactionTypeId: 0,
                transactionDate: formatLocalDate(new Date()),
                amount: 0,
                occupancyId: ''
              });
              setShowForm(true);
            }}
          >
            <span aria-hidden="true">+</span>
            Add Transaction
          </button>
        )}
      </header>
      {error && <div className="error-message">{error}</div>}
      {successMessage && <div className="success-message">{successMessage}</div>}

      {!incomeOnly && (
        <div className="transaction-tabs" role="tablist" aria-label="Transaction views">
          <button
            type="button"
            className={`transaction-tab ${activeTab === 'transactions' ? 'active' : ''}`}
            onClick={() => setActiveTab('transactions')}
            role="tab"
            aria-selected={activeTab === 'transactions'}
          >
            Transactions
          </button>
          <button
            type="button"
            className={`transaction-tab ${activeTab === 'yearly-expenses' ? 'active' : ''}`}
            onClick={() => setActiveTab('yearly-expenses')}
            role="tab"
            aria-selected={activeTab === 'yearly-expenses'}
          >
            Year-Wise Expenses
          </button>
          <button
            type="button"
            className={`transaction-tab ${activeTab === 'monthly-expenses' ? 'active' : ''}`}
            onClick={() => setActiveTab('monthly-expenses')}
            role="tab"
            aria-selected={activeTab === 'monthly-expenses'}
          >
            Month-Wise Expenses
          </button>
          <button
            type="button"
            className={`transaction-tab ${activeTab === 'day-wise-expenses' ? 'active' : ''}`}
            onClick={() => setActiveTab('day-wise-expenses')}
            role="tab"
            aria-selected={activeTab === 'day-wise-expenses'}
          >
            Day-Wise Expenses
          </button>
        </div>
      )}

      {(incomeOnly || activeTab === 'transactions') && (
        <section className="transactions-summary" aria-label="Transaction summary">
          <article className="transactions-summary-card">
            <span>Transactions</span>
            <strong>{transactionSummary.count}</strong>
          </article>
          <article className="transactions-summary-card income">
            <span>Income</span>
            <strong>₹{formatAmount(transactionSummary.income)}</strong>
          </article>
          <article className="transactions-summary-card expense">
            <span>Expenses</span>
            <strong>₹{formatAmount(transactionSummary.expenses)}</strong>
          </article>
          <article className="transactions-summary-card net">
            <span>Net Balance</span>
            <strong>₹{formatAmount(transactionSummary.net)}</strong>
          </article>
        </section>
      )}

      {!incomeOnly && activeTab === 'yearly-expenses' && <div className="category-section expense-report-page">
        <div className="category-header">
          <h3 className="category-title">Year-Wise Expense Report</h3>
          <div className="category-stats">
            <select
              className="sort-select"
              value={selectedExpenseYear}
              onChange={(e) => setSelectedExpenseYear(e.target.value)}
              aria-label="Filter expense report by year"
            >
              <option value="all">All Years</option>
              {expenseYearOptions.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
            <span className="stat-badge">Till date for current year</span>
          </div>
        </div>
        {filteredYearlyExpenseReport.length === 0 ? (
          <div className="no-results-message">
            <p>No expense transactions available for report.</p>
          </div>
        ) : (
          <div className="expense-report-content">
            {expensePieSlices.length > 0 && (
              <div className="expense-pie-section">
                <div className="expense-pie-wrap">
                  <svg viewBox="0 0 240 240" className="expense-pie-svg">
                    {expensePieSlices.map((slice) => (
                      <path key={slice.label} d={describePieArc(120, 120, 98, slice.startAngle, slice.endAngle)} fill={slice.color} stroke="#ffffff" strokeWidth="1.5" />
                    ))}
                    <circle cx="120" cy="120" r="52" fill="#ffffff" />
                    <text x="120" y="112" textAnchor="middle" className="expense-pie-total-label">Total</text>
                    <text x="120" y="133" textAnchor="middle" className="expense-pie-total-value">₹{formatAmount(expensePieTotal, 0)}</text>
                  </svg>
                </div>
                <div className="expense-pie-legend">
                  {expensePieSlices.map((slice) => (
                    <div key={slice.label} className="expense-pie-legend-item-wrap">
                      <div className="expense-pie-legend-item">
                        <span className="expense-pie-color-dot" style={{ backgroundColor: slice.color }} />
                        <span className="expense-pie-label">{slice.label}</span>
                        <span className="expense-pie-value">₹{formatAmount(slice.value)}</span>
                        <span className="expense-pie-share">{slice.percentage.toFixed(1)}%</span>
                      </div>
                      {slice.label === 'Others' && slice.breakdown && slice.breakdown.length > 0 && (
                        <div className="expense-pie-others-breakdown">
                          {slice.breakdown.map((item) => (
                            <div key={item.label} className="expense-pie-others-row">
                              <span>{item.label}</span>
                              <span>₹{formatAmount(item.value)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="table-responsive">
              <table className="data-table expense-report-table">
                <thead>
                  <tr>
                    <th>Year</th>
                    <th>Covered Period</th>
                    <th className="text-right">Expense Count</th>
                    <th className="text-right">Total Expense (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredYearlyExpenseReport.map((row) => (
                    <tr key={row.year}>
                      <td>{row.year}</td>
                      <td>{row.periodLabel}</td>
                      <td className="text-right">{row.transactionCount}</td>
                      <td className="text-right">{formatAmount(row.totalExpense)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="expense-category-year-grid">
              {yearlyExpenseCategoryCharts.map((yearChart) => (
                <div key={yearChart.year} className="expense-category-year-card">
                  <div className="expense-category-year-header">
                    <h4>Expense Category Pie - {yearChart.year}</h4>
                    <p>{yearChart.periodLabel}</p>
                  </div>

                  {yearChart.slices.length === 0 ? (
                    <div className="chart-info-state">No expense category data for this year.</div>
                  ) : (
                    <div className="expense-pie-section">
                      <div className="expense-pie-wrap">
                        <svg viewBox="0 0 240 240" className="expense-pie-svg">
                          {yearChart.slices.map((slice) => (
                            <path key={slice.label} d={describePieArc(120, 120, 98, slice.startAngle, slice.endAngle)} fill={slice.color} stroke="#ffffff" strokeWidth="1.5" />
                          ))}
                          <circle cx="120" cy="120" r="52" fill="#ffffff" />
                          <text x="120" y="112" textAnchor="middle" className="expense-pie-total-label">Total</text>
                          <text x="120" y="133" textAnchor="middle" className="expense-pie-total-value">₹{formatAmount(yearChart.total, 0)}</text>
                        </svg>
                      </div>
                      <div className="expense-pie-legend">
                        {yearChart.slices.map((slice) => (
                          <div key={slice.label} className="expense-pie-legend-item-wrap">
                            <div className="expense-pie-legend-item">
                              <span className="expense-pie-color-dot" style={{ backgroundColor: slice.color }} />
                              <span className="expense-pie-label" title={slice.label}>{slice.label}</span>
                              <span className="expense-pie-value">₹{formatAmount(slice.value)}</span>
                              <span className="expense-pie-share">{slice.percentage.toFixed(1)}%</span>
                            </div>
                            {slice.label === 'Others' && slice.breakdown && slice.breakdown.length > 0 && (
                              <div className="expense-pie-others-breakdown">
                                {slice.breakdown.map((item) => (
                                  <div key={item.label} className="expense-pie-others-row">
                                    <span title={item.label}>{item.label}</span>
                                    <span>₹{formatAmount(item.value)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>}

      {!incomeOnly && activeTab === 'monthly-expenses' && (
        <div className="category-section expense-report-page">
          <div className="category-header">
            <h3 className="category-title">Month-Wise Expense Report</h3>
            <div className="category-stats">
              <select
                className="sort-select"
                value={selectedMonthlyExpenseYear}
                onChange={(event) => setSelectedMonthlyExpenseYear(event.target.value)}
                aria-label="Select expense report year"
              >
                {expenseYearOptions.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
              <span className="stat-badge">Calendar year</span>
            </div>
          </div>
          {monthlyExpensePieSlices.length === 0 ? (
            <div className="no-results-message">
              <p>No expense transactions available for {selectedMonthlyExpenseYear}.</p>
            </div>
          ) : (
            <div className="expense-report-content">
              <div className="expense-pie-section">
                <div className="expense-pie-wrap">
                  <svg viewBox="0 0 240 240" className="expense-pie-svg">
                    {monthlyExpensePieSlices.map((slice) => (
                      <path key={slice.label} d={describePieArc(120, 120, 98, slice.startAngle, slice.endAngle)} fill={slice.color} stroke="#ffffff" strokeWidth="1.5" />
                    ))}
                    <circle cx="120" cy="120" r="52" fill="#ffffff" />
                    <text x="120" y="112" textAnchor="middle" className="expense-pie-total-label">Total</text>
                    <text x="120" y="133" textAnchor="middle" className="expense-pie-total-value">₹{formatAmount(monthlyExpenseTotal, 0)}</text>
                  </svg>
                </div>
                <div className="expense-pie-legend">
                  {monthlyExpensePieSlices.map((slice) => (
                    <div key={slice.label} className="expense-pie-legend-item">
                      <span className="expense-pie-color-dot" style={{ backgroundColor: slice.color }} />
                      <span className="expense-pie-label">{slice.label}</span>
                      <span className="expense-pie-value">₹{formatAmount(slice.value)}</span>
                      <span className="expense-pie-share">{slice.percentage.toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="table-responsive">
                <table className="data-table expense-report-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="text-right">Expense Count</th>
                      <th className="text-right">Total Expense (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyExpenseReport.map((row) => (
                      <tr key={row.monthIndex}>
                        <td>{row.month}</td>
                        <td className="text-right">{row.transactionCount}</td>
                        <td className="text-right">{formatAmount(row.totalExpense)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {!incomeOnly && activeTab === 'day-wise-expenses' && (
        <div className="category-section expense-report-page">
          <div className="category-header">
            <h3 className="category-title">Day-Wise Expense Report</h3>
            <div className="category-stats">
              <input
                type="month"
                className="sort-select"
                value={selectedDailyExpenseMonth}
                onChange={(event) => setSelectedDailyExpenseMonth(event.target.value)}
                aria-label="Select daily expense report month"
              />
              <span className="stat-badge">Daily totals</span>
            </div>
          </div>

          {dailyExpenseReport.length === 0 ? (
            <div className="no-results-message">
              <p>No expense transactions available for {selectedDailyExpenseMonth}.</p>
            </div>
          ) : (
            <div className="expense-report-content">
              <div className="daily-expense-summary-row">
                <div className="daily-expense-total-wrapper">
                  <button
                    type="button"
                    className="stat-badge total expense-total daily-expense-total-trigger"
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      setDailyExpenseTooltipPosition({
                        top: rect.bottom + 10,
                        left: Math.min(rect.left, window.innerWidth - 540)
                      });
                      setShowDailyExpenseTooltip((current) => !current);
                    }}
                    aria-expanded={showDailyExpenseTooltip}
                    aria-label="Show total expense details"
                  >
                    Total: ₹{formatAmount(dailyExpenseTotal)}
                  </button>
                  {showDailyExpenseTooltip && (
                    <div
                      className="daily-expense-tooltip"
                      role="tooltip"
                      style={{
                        top: `${dailyExpenseTooltipPosition.top}px`,
                        left: `${dailyExpenseTooltipPosition.left}px`
                      }}
                    >
                      <div className="daily-expense-tooltip-header">Expense details</div>
                      <div className="daily-expense-tooltip-body">
                        {dailyExpenseDescriptionBreakdown.length === 0 ? (
                          <span>No expense details available.</span>
                        ) : (
                          dailyExpenseDescriptionBreakdown.slice(0, 25).map((row) => (
                            <div key={`${row.date}-${row.description}`} className="daily-expense-tooltip-row">
                              <span>{row.label}</span>
                              <span>{row.description}</span>
                              <strong>₹{formatAmount(row.total)}</strong>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div className="stat-badge">Days with activity: {dailyExpenseReport.filter((row) => row.transactionCount > 0).length}</div>
              </div>

              <div className="expense-pie-section">
                <div className="expense-pie-wrap">
                  {dailyExpensePieSlices.length === 0 ? (
                    <div className="chart-info-state">No expense activity for this month.</div>
                  ) : (
                    <svg viewBox="0 0 240 240" className="expense-pie-svg" aria-label="Daily expense circular chart">
                      {dailyExpensePieSlices.map((slice) => (
                        <path
                          key={slice.label}
                          d={describePieArc(120, 120, 98, slice.startAngle, slice.endAngle)}
                          fill={slice.color}
                          stroke="#ffffff"
                          strokeWidth="1.5"
                          onClick={() => setSelectedDailyExpenseDate(slice.date || null)}
                          style={{ cursor: 'pointer' }}
                        />
                      ))}
                      <circle cx="120" cy="120" r="52" fill="#ffffff" />
                      <text x="120" y="112" textAnchor="middle" className="expense-pie-total-label">Total</text>
                      <text x="120" y="133" textAnchor="middle" className="expense-pie-total-value">₹{formatAmount(dailyExpensePieTotal, 0)}</text>
                    </svg>
                  )}
                </div>
                <div className="expense-pie-legend">
                  {dailyExpensePieSlices.map((slice) => (
                    <div key={slice.label} className="expense-pie-legend-item-wrap">
                      <button
                        type="button"
                        className={`expense-pie-legend-item ${selectedDailyExpenseDate === slice.date ? 'selected' : ''}`}
                        onClick={() => setSelectedDailyExpenseDate((current) => current === slice.date ? null : slice.date || null)}
                        aria-label={`View transactions for ${slice.label}`}
                      >
                        <span className="expense-pie-color-dot" style={{ backgroundColor: slice.color }} />
                        <span className="expense-pie-label" title={slice.label}>{slice.label}</span>
                        <span className="expense-pie-value">₹{formatAmount(slice.value)}</span>
                        <span className="expense-pie-share">{slice.percentage.toFixed(1)}%</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="table-responsive">
                <table className="data-table expense-report-table daily-expense-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th className="text-right">Expense Count</th>
                      <th className="text-right">Total Expense (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailyExpenseReport.map((row) => (
                      <tr
                        key={row.date}
                        className={row.transactionCount > 0 ? 'daily-expense-row active' : 'daily-expense-row'}
                        onClick={() => setSelectedDailyExpenseDate((current) => current === row.date ? null : row.date)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>{row.label}</td>
                        <td className="text-right">{row.transactionCount}</td>
                        <td className="text-right">{formatAmount(row.totalExpense)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="daily-expense-breakdown">
                <div className="daily-expense-breakdown-header">
                  <h4>Expense description groupings</h4>
                </div>
                {dailyExpenseDescriptionBreakdown.length === 0 ? (
                  <div className="chart-info-state">No expense description groups for this month.</div>
                ) : (
                  <div className="table-responsive">
                    <table className="data-table expense-report-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Description</th>
                          <th className="text-right">Entries</th>
                          <th className="text-right">Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dailyExpenseDescriptionBreakdown.map((row) => (
                          <tr key={`${row.date}-${row.description}`}>
                            <td>{row.label}</td>
                            <td>{row.description}</td>
                            <td className="text-right">{row.count}</td>
                            <td className="text-right">{formatAmount(row.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {selectedDailyExpenseDate && (
        <div className="modal-overlay" role="presentation" onClick={() => setSelectedDailyExpenseDate(null)}>
          <div className="modal-content daily-transaction-popup" role="dialog" aria-modal="true" aria-label="Transactions for selected date" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {new Date(selectedDailyExpenseDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
              </h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedDailyExpenseDate(null)}>
                Close
              </button>
            </div>

            {selectedDailyTransactions.length === 0 ? (
              <div className="chart-info-state">No expense transactions recorded for this date.</div>
            ) : (
              <div className="table-responsive">
                <table className="data-table expense-report-table">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>Type</th>
                      <th className="text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDailyTransactions.map((transaction) => (
                      <tr key={transaction.id}>
                        <td>{transaction.description}</td>
                        <td>{transaction.transactionType?.transactionType || 'Unknown'}</td>
                        <td className="text-right">{formatAmount(transaction.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {(incomeOnly || activeTab === 'transactions') && <>
      <div className="toolbar">
        <input
          type="text"
          placeholder="Search transactions..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="search-input"
        />
        <div className="date-filter-group">
          <label>From:</label>
          <input
            type="date"
            value={dateRange.startDate}
            onChange={(e) => setDateRange({ ...dateRange, startDate: e.target.value })}
            className="date-input"
          />
          <label>To:</label>
          <input
            type="date"
            value={dateRange.endDate}
            onChange={(e) => setDateRange({ ...dateRange, endDate: e.target.value })}
            className="date-input"
          />
          <button
            className="btn btn-sm btn-secondary"
            onClick={() => {
              const dates = getMonthDateRange(selectedMonth);
              setDateRange({ startDate: dates.startDate, endDate: dates.endDate });
            }}
            title={selectedMonth ? `Reset to ${selectedMonth}` : 'Reset to current month'}
          >
            Reset
          </button>
        </div>
        <SearchableDropdown
          value={sortBy}
          onChange={(option) => setSortBy(option.id as any)}
          options={[
            { id: 'date-desc', label: 'Newest First' },
            { id: 'amount-desc', label: 'Highest Amount' },
            { id: 'amount-asc', label: 'Lowest Amount' }
          ]}
          placeholder="Sort by..."
        />
        <div className="view-mode-toggle">
          <button
            className={`btn ${viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('list')}
            title="List view"
          >
            List view
          </button>
          <button
            className={`btn ${viewMode === 'category' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('category')}
            title="Category-wise view"
          >
            By category
          </button>
        </div>
      </div>

      {showForm && (
        <div className="form-container" ref={formContainerRef}>
          <div className="transaction-form-heading">
            <span>{editingTransaction ? 'UPDATE RECORD' : 'NEW RECORD'}</span>
            <h3>{editingTransaction ? 'Edit Transaction' : 'Add New Transaction'}</h3>
          </div>
          <form onSubmit={handleSubmit}>
            <textarea
              ref={descriptionInputRef}
              placeholder="Description"
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              autoComplete="off"
              required
            />
            <select
              value={formData.transactionTypeId || ''}
              onChange={(event) => setFormData({ ...formData, transactionTypeId: Number(event.target.value) })}
              required
              aria-label="Transaction type"
            >
              <option value="" disabled>Select Transaction Type</option>
              {transactionTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {getTransactionTypeOptionIcon(type.transactionType)} {type.transactionType}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={formData.transactionDate}
              onChange={(e) => setFormData({ ...formData, transactionDate: e.target.value })}
              required
            />
            <div className="transaction-amount-field">
              <input
                type="number"
                placeholder="Amount"
                step="0.01"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: parseFloat(e.target.value) })}
                required
              />
              <button
                type="button"
                className="transaction-calculator-trigger"
                aria-expanded={calculatorOpen}
                aria-label="Open amount calculator"
                onClick={() => {
                  setCalculatorExpression(formData.amount ? String(formData.amount) : '');
                  setCalculatorError(null);
                  setCalculatorOpen((open) => !open);
                }}
              >
                Calc
              </button>
              {calculatorOpen && (
                <div className="transaction-calculator" role="group" aria-label="Amount calculator">
                  <div className="transaction-calculator-display" aria-live="polite">
                    {calculatorExpression.replace(/\*/g, '×').replace(/\//g, '÷') || '0'}
                  </div>
                  {calculatorError && <div className="transaction-calculator-error" role="alert">{calculatorError}</div>}
                  <div className="transaction-calculator-keys">
                    {[
                      ['7', '8', '9', '/'],
                      ['4', '5', '6', '*'],
                      ['1', '2', '3', '-'],
                      ['0', '.', 'backspace', '+']
                    ].map((row, rowIndex) => (
                      <div className="transaction-calculator-row" key={rowIndex}>
                        {row.map((key) => (
                          <button
                            type="button"
                            key={key}
                            className={'+-*/'.includes(key) ? 'operator' : ''}
                            aria-label={key === 'backspace' ? 'Backspace' : key === '*' ? 'Multiply' : key === '/' ? 'Divide' : key}
                            onClick={() => handleCalculatorKey(key)}
                          >
                            {key === 'backspace' ? '⌫' : key === '*' ? '×' : key === '/' ? '÷' : key}
                          </button>
                        ))}
                      </div>
                    ))}
                    <div className="transaction-calculator-row">
                      <button type="button" className="clear" onClick={() => handleCalculatorKey('clear')}>Clear</button>
                      <button type="button" className="equals" onClick={handleCalculatorEquals}>=</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <input
              type="number"
              placeholder="Occupancy ID (optional)"
              value={formData.occupancyId}
              onChange={(e) => setFormData({ ...formData, occupancyId: e.target.value })}
            />
            <div className="form-buttons">
              <button type="submit" className="btn btn-success" disabled={loading}>
                {loading ? 'Saving...' : 'Save Transaction'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : filteredTransactions.length === 0 ? (
        <div className="no-results-message">
          <p>No transactions found.</p>
        </div>
      ) : viewMode === 'list' ? (
        <div className="table-responsive transaction-list-wrapper">
          <table className="data-table transaction-list-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Type</th>
                <th>Date</th>
                <th className="text-right">Amount (₹)</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.map((transaction) => (
                <tr key={transaction.id}>
                  <td data-label="Description">
                    <span className="transaction-description-value">
                      {getTransactionTypeIcon(transaction.transactionType?.transactionType)}
                      <span className="transaction-description-text">{transaction.description}</span>
                    </span>
                  </td>
                  <td data-label="Type">{transaction.transactionType?.transactionType || 'Unknown'}</td>
                  <td data-label="Date"><span className="transaction-date-value">{new Date(transaction.transactionDate).toLocaleDateString()}</span></td>
                  <td data-label="Amount (₹)" className={getTransactionAmountClassName(transaction.transactionType?.transactionType)}><span className="transaction-amount-value">{formatAmount(transaction.amount)}</span></td>
                  <td data-label="Actions" className="actions">
                    <button className="btn btn-sm btn-info" onClick={() => handleEdit(transaction)}>
                      Edit
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => setShowDeleteConfirm(transaction.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          {Object.entries(
            filteredTransactions.reduce((groups: { [key: number]: { type: string; transactions: Transaction[]; total: number } }, transaction) => {
              const typeId = transaction.transactionTypeId;
              if (!groups[typeId]) {
                groups[typeId] = {
                  type: transaction.transactionType?.transactionType || 'Unknown',
                  transactions: [],
                  total: 0
                };
              }
              groups[typeId].transactions.push(transaction);
              groups[typeId].total += transaction.amount;
              return groups;
            }, {})
          ).map(([typeId, groupedData]) => (
            <div key={typeId} className="category-section">
              <div className="category-header">
                <h3 className="category-title">
                  {groupedData.type}
                </h3>
                <div className="category-stats">
                  <span className="stat-badge">Count: {groupedData.transactions.length}</span>
                  <span className={getCategoryTotalBadgeClassName(groupedData.type)}>Total: ₹{formatAmount(groupedData.total)}</span>
                </div>
              </div>
              <div className="table-responsive transaction-list-wrapper">
                <table className="data-table transaction-list-table">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>Date</th>
                      <th className="text-right">Amount (₹)</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupedData.transactions.map((transaction) => (
                      <tr key={transaction.id}>
                        <td data-label="Description">
                          <span className="transaction-description-value">
                            {getTransactionTypeIcon(transaction.transactionType?.transactionType)}
                            <span className="transaction-description-text">{transaction.description}</span>
                          </span>
                        </td>
                        <td data-label="Date"><span className="transaction-date-value">{new Date(transaction.transactionDate).toLocaleDateString()}</span></td>
                        <td data-label="Amount (₹)" className={getTransactionAmountClassName(transaction.transactionType?.transactionType)}><span className="transaction-amount-value">{formatAmount(transaction.amount)}</span></td>
                        <td data-label="Actions" className="actions">
                          <svg
                              onClick={() => handleEdit(transaction)}
                              xmlns="http://www.w3.org/2000/svg"
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              style={{ cursor: "pointer", color: "#0dcaf0", marginRight: "10px" }}
                            >
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                            </svg>
                            <svg
                              onClick={() => setShowDeleteConfirm(transaction.id)}
                              xmlns="http://www.w3.org/2000/svg"
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              style={{ cursor: "pointer", color: "#dc3545" }}
                            >
                              <path d="M3 6h18" />
                              <path d="M8 6V4h8v2" />
                              <path d="M19 6l-1 14H6L5 6" />
                              <path d="M10 11v5" />
                              <path d="M14 11v5" />
                            </svg>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {filteredTransactions.length > 0 && (
            <div className="net-balance-summary">
              <div className="net-balance-content">
                <span className="net-balance-label">Net Balance (Total Amount):</span>
                <span className="net-balance-value">₹{formatAmount(filteredTransactions.reduce((sum, t) => {
                  const transactionType = t.transactionType?.transactionType;
                  if (transactionType === 'Income') {
                    return sum + t.amount;
                  } else if (transactionType === 'Expense' || transactionType === 'CashDep') {
                    return sum - t.amount;
                  }
                  return sum;
                }, 0))}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {showDeleteConfirm && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Confirm Delete</h3>
            <p>Are you sure you want to delete this transaction?</p>
            <div className="modal-buttons">
              <button
                className="btn btn-danger"
                onClick={() => handleDelete(showDeleteConfirm)}
              >
                Delete
              </button>
              <button className="btn btn-secondary" onClick={() => setShowDeleteConfirm(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      </>}
    </div>
  );
}
