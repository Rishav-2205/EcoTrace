import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Search, ArrowRight, Package } from 'lucide-react';
import { productsService } from '@/api/services';
import { useToast } from '@/context/ToastContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { AssessmentStatusBadge } from '@/components/ui/status-badge';
import { PageLoadingSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';

const createProductSchema = z.object({
  name: z.string().min(2, 'Product name is required'),
  sku: z.string().min(2, 'SKU is required'),
  category: z.string().min(2, 'Category is required'),
  volumeLabel: z.string().min(1, 'Volume / size is required'),
  description: z.string().min(5, 'Short description is required'),
});

type CreateProductFormValues = z.infer<typeof createProductSchema>;

export function ProductsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const { data: products = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['products'],
    queryFn: productsService.list,
  });

  const form = useForm<CreateProductFormValues>({
    resolver: zodResolver(createProductSchema),
    defaultValues: {
      name: '',
      sku: '',
      category: 'Beverage — Still Water',
      volumeLabel: '500 ml',
      description: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateProductFormValues) =>
      productsService.create({
        ...values,
        targetMarkets: ['EU'],
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast({
        title: 'Product created',
        description: `${created.name} (${created.sku}) added.`,
        variant: 'success',
      });
      form.reset();
      setCreateOpen(false);
    },
    onError: (err) => {
      toast({
        title: 'Failed to create product',
        description: err instanceof Error ? err.message : 'Unexpected error',
        variant: 'error',
      });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  if (isLoading) return <PageLoadingSkeleton />;
  if (isError) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load products.'}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search products or SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Create Product
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Package className="h-5 w-5" />}
                title="No matching products"
                description="Clear search or add a new packaging SKU."
                actionLabel="Create Product"
                onAction={() => setCreateOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium">Packaging Components</th>
                    <th className="px-4 py-3 font-medium">Assessment Status</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((product) => {
                    const componentSummary = product.components
                      .map((c) => `${c.name} — ${c.material}`)
                      .join(' • ');

                    return (
                      <tr key={product.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3.5">
                          <Link
                            to={`/workspace/products/${product.id}`}
                            className="font-semibold text-foreground hover:text-primary"
                          >
                            {product.name}
                          </Link>
                          <div className="text-[11px] text-muted-foreground">
                            {product.volumeLabel}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-muted-foreground">{product.category}</td>
                        <td className="px-4 py-3.5 text-foreground max-w-md">
                          {componentSummary || 'No components configured'}
                        </td>
                        <td className="px-4 py-3.5">
                          <AssessmentStatusBadge status={product.assessmentStatus} />
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <Button asChild variant="outline" size="sm">
                            <Link to={`/workspace/products/${product.id}`}>
                              View
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Product</DialogTitle>
            <DialogDescription>
              Register a packaged product for EU compliance evaluation.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={form.handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prod-name">Product Name</Label>
                <Input
                  id="prod-name"
                  placeholder="e.g. AquaPure Sparkling Bottle"
                  {...form.register('name')}
                />
                {form.formState.errors.name && (
                  <p className="text-[11px] text-destructive">
                    {form.formState.errors.name.message}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prod-sku">SKU Code</Label>
                <Input id="prod-sku" placeholder="e.g. AQ-SP-330" {...form.register('sku')} />
                {form.formState.errors.sku && (
                  <p className="text-[11px] text-destructive">
                    {form.formState.errors.sku.message}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prod-cat">Category</Label>
                <Input id="prod-cat" {...form.register('category')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prod-vol">Volume</Label>
                <Input id="prod-vol" placeholder="e.g. 500 ml" {...form.register('volumeLabel')} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-desc">Description</Label>
              <Textarea
                id="prod-desc"
                placeholder="Describe packaging format..."
                {...form.register('description')}
              />
              {form.formState.errors.description && (
                <p className="text-[11px] text-destructive">
                  {form.formState.errors.description.message}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating...' : 'Create Product'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
