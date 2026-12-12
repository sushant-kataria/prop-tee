import { Breakdown } from '../components/OwnerInsights';
import React, { useState } from 'react';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { Expense } from '../types';
import { Receipt, Plus, Trash2, Loader2 } from 'lucide-react';
import { trackEvent } from '../lib/analytics';
import { apiRequest, invalidateTables } from '../lib/api';
import PasswordDeleteModal from '../components/PasswordDeleteModal';
import { toast } from '../lib/toast';


const Expenses: React.FC = () => {
  const { data: expenses, loading, setData: setExpenses } = useSupabase<Expense>('expenses');
  const { isDemo, user } = useAuth();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{show: boolean, id: number | null}>({show: false, id: null});

  const [formData, setFormData] = useState({
    title: '',
    amount: '',
    category: 'Maintenance',
    date: new Date().toISOString().split('T')[0],
    description: ''
  });

  const [period, setPeriod] = useState('');
  const periods = [...new Set(expenses.map(e => e.date?.slice(0,7)).filter(Boolean))].sort().reverse();
  const visible = expenses.filter(e => !period || e.date?.startsWith(period));
  const totalExpenses = visible.reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    if (!user && !isDemo) {
      toast("You must be logged in to add expenses.");
      setIsSubmitting(false);
      return;
    }

    if (isDemo) {
      toast("Demo Mode: Cannot add real data.");
      setIsSubmitting(false);
      return;
    }

    try {
      const res = await apiRequest<{ expense: Expense }>('/admin/expenses', {
        method: 'POST',
        body: JSON.stringify({
          title: formData.title,
          amount: Number(formData.amount),
          category: formData.category,
          date: formData.date,
          description: formData.description,
        }),
      });

      if (res?.expense) {
        setExpenses(prev => [...prev, res.expense]);
      }

      trackEvent('expense_recorded');
      invalidateTables('expenses');
      setIsModalOpen(false);
      setFormData({
        title: '',
        amount: '',
        category: 'Maintenance',
        date: new Date().toISOString().split('T')[0],
        description: ''
      });
    } catch (error: any) {
      console.error("Insert Error:", error);
      toast(`Failed to add expense: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id?: string | number) => {
    console.log('🔴 handleDelete CALLED with ID:', id, 'Type:', typeof id);
    
    if (isDemo) {
        console.log('Blocked: Demo mode');
        toast("Action Restricted: You are in Demo Mode. Cannot delete real data.");
        return;
    }

    if (!id) {
        console.error('❌ ID is undefined/null');
        toast("Error: Expense ID missing.");
        return;
    }
    
    // Show custom confirmation dialog instead of browser confirm()
    console.log('Showing confirmation dialog for ID:', id);
    setDeleteConfirm({show: true, id: Number(id)});
  };

  const confirmDelete = async () => {
    const id = deleteConfirm.id;
    setDeleteConfirm({show: false, id: null});
    
    if (!id) return;
    
    console.log('🗑️ Confirmed - Proceeding with delete for expense ID:', id);
    
    const previousExpenses = [...expenses];
    
    // Optimistic UI update
    console.log('Removing from UI optimistically...');
    setExpenses(prev => prev.filter(e => e.id !== id));

    try {
      await apiRequest(`/admin/expenses/${id}`, {
        method: 'DELETE',
      });
      invalidateTables('expenses');
    } catch (error: any) {
      console.error("❌ Delete operation failed:", error);
      setExpenses(previousExpenses);
      toast(`Failed to delete expense: ${error.message}`);
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-28 md:pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
           <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">Expenses</h1>
           <p className="text-xs sm:text-sm text-muted-foreground">Track property maintenance and operational costs.</p>
        </div>
        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-end">
            <div className="bg-secondary/60 border border-border text-foreground px-3 py-1.5 rounded-lg flex items-center gap-2">
                <Receipt className="size-4 text-muted-foreground" />
                <span className="font-semibold text-base sm:text-lg font-mono">₹{totalExpenses.toLocaleString('en-IN')}</span>
                <span className="text-xs text-muted-foreground font-medium">Spent</span>
            </div>
            <button 
                onClick={() => setIsModalOpen(true)}
                className="bg-primary text-primary-foreground px-3 py-2 rounded-lg text-xs font-semibold hover:bg-primary/90 transition-colors shadow-sm flex items-center gap-1.5"
            >
                <Plus className="size-3.5" /> Add Expense
            </button>
        </div>
      </div>


      <label className="flex justify-between items-center font-medium">
        Expense period
        <select className="h-11 px-3 bg-card border border-border rounded-xl" value={period} onChange={e => setPeriod(e.target.value)}>
          <option value="">All months</option>
          {periods.map(ym => <option key={ym} value={ym}>{new Date(ym + '-01T12:00:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</option>)}
        </select>
      </label>
      <Breakdown label="Spending by category" entries={visible.map(e => [e.category || 'Other', e.amount])}/>
      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        {/* Mobile View: Cards */}
        <div className="block sm:hidden divide-y divide-border">
          {visible.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              {loading ? 'Loading...' : 'No expenses recorded.'}
            </div>
          ) : (
            [...visible].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map((expense) => (
              <div key={expense.id} className="p-3 flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-xs text-foreground truncate">{expense.title}</p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                    <span>{expense.date}</span>
                    <span>•</span>
                    <span className="text-foreground">{expense.category}</span>
                    {expense.description && (
                      <>
                        <span>•</span>
                        <span className="truncate max-w-[120px]">{expense.description}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <p className="font-mono font-semibold text-xs text-destructive">
                    -₹{expense.amount.toLocaleString()}
                  </p>
                  <button 
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleDelete(expense.id);
                    }}
                    className="p-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors"
                    title="Delete Expense"
                    type="button"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop / Tablet View: Tight Compact Table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-secondary/40 text-muted-foreground font-medium border-b border-border text-xs">
              <tr>
                <th className="px-3.5 py-2.5">Date</th>
                <th className="px-3.5 py-2.5">Title</th>
                <th className="px-3.5 py-2.5">Category</th>
                <th className="px-3.5 py-2.5">Description</th>
                <th className="px-3.5 py-2.5 text-right">Amount</th>
                <th className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...visible].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map((expense) => (
                <tr key={expense.id} className="hover:bg-muted/40 transition-colors">
                  <td className="px-3.5 py-2.5 text-muted-foreground font-mono text-xs">
                    {expense.date}
                  </td>
                  <td className="px-3.5 py-2.5 font-medium text-foreground">
                    {expense.title}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-secondary text-foreground border border-border">
                        {expense.category}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 text-muted-foreground max-w-xs truncate text-xs">
                    {expense.description || '-'}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-xs text-foreground">
                    - ₹{expense.amount.toLocaleString()}
                  </td>
                   <td className="px-3.5 py-2.5 text-right">
                    <button 
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDelete(expense.id);
                        }}
                        className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                        title="Delete Expense"
                        type="button"
                    >
                        <Trash2 className="size-3.5" />
                    </button>
                   </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">
                        {loading ? 'Loading...' : 'No expenses recorded.'}
                    </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Expense Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-background w-full max-w-md rounded-xl shadow-2xl border border-border p-6 animate-in zoom-in-95">
                <h3 className="text-lg font-semibold mb-4">Add New Expense</h3>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                        <label className="text-xs font-medium text-muted-foreground">Title</label>
                        <input 
                            required 
                            className="w-full p-2 border border-border rounded-md bg-background" 
                            placeholder="e.g. Electric Bill"
                            value={formData.title}
                            onChange={e => setFormData({...formData, title: e.target.value})}
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                             <label className="text-xs font-medium text-muted-foreground">Amount</label>
                             <input 
                                required type="number" 
                                className="w-full p-2 border border-border rounded-md bg-background" 
                                placeholder="0.00"
                                value={formData.amount}
                                onChange={e => setFormData({...formData, amount: e.target.value})}
                             />
                        </div>
                        <div className="space-y-2">
                             <label className="text-xs font-medium text-muted-foreground">Date</label>
                             <input 
                                required type="date" 
                                className="w-full p-2 border border-border rounded-md bg-background"
                                value={formData.date}
                                onChange={e => setFormData({...formData, date: e.target.value})}
                             />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-medium text-muted-foreground">Category</label>
                        <select 
                            className="w-full p-2 border border-border rounded-md bg-background"
                            value={formData.category}
                            onChange={e => setFormData({...formData, category: e.target.value})}
                        >
                            <option value="Maintenance">Maintenance</option>
                            <option value="Utilities">Utilities</option>
                            <option value="Staff">Staff</option>
                            <option value="Supplies">Supplies</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-medium text-muted-foreground">Description</label>
                        <textarea 
                            className="w-full p-2 border border-border rounded-md bg-background" 
                            rows={2}
                            value={formData.description}
                            onChange={e => setFormData({...formData, description: e.target.value})}
                        />
                    </div>
                    <div className="flex gap-2 pt-2">
                        <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-2 border border-border rounded-md hover:bg-accent">Cancel</button>
                        <button type="submit" disabled={isSubmitting} className="flex-1 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 flex items-center justify-center gap-2">
                            {isSubmitting && <Loader2 className="w-3 h-3 animate-spin"/>} Save
                        </button>
                    </div>
                </form>
            </div>
        </div>
      )}

      {/* Password Protected Delete Confirmation Modal */}
      <PasswordDeleteModal
        open={deleteConfirm.show}
        onOpenChange={(open) => setDeleteConfirm(prev => ({ ...prev, show: open }))}
        title="Delete Expense Record"
        description="Are you sure you want to delete this expense record? Enter admin security code to confirm."
        itemDetails={
          deleteConfirm.id ? (
            <div className="flex items-center justify-between">
              <span>{expenses.find(e => e.id === deleteConfirm.id)?.title || 'Expense'}</span>
              <span className="font-semibold text-destructive font-mono">
                ₹{expenses.find(e => e.id === deleteConfirm.id)?.amount?.toLocaleString()}
              </span>
            </div>
          ) : undefined
        }
        onConfirm={confirmDelete}
      />
    </div>
  );
};

export default Expenses;
