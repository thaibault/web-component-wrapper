// -*- coding: utf-8 -*-
/** @module WebParts/template */
'use strict'
/* !
    region header
    [Project page](https://tsickert.com/web-component-wrapper)

    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {CompilationResult, Mapping} from 'clientnode'

import type {
    CompiledDomNodeTemplateItem,
    CompilerOptions,
    DomNodeToCompiledTemplateMap,
    ScopeDeclaration
} from '../type'
import type Web from '../Web'

import {compile} from 'clientnode'

import {log} from './log'
// endregion
/**
 * Component properties and methods needed to compile and evaluate templates.
 */
export type TemplateComponent = Pick<
    Web,
    'applyBindings' |
    'compileDomNodeTemplate' |
    'domNodeTemplateCache' |
    'evaluateCompiledDomNodeTemplate' |
    'self'
>
/**
 * Compiles given node content and their children. Provides a corresponding
 * map of compiled template functions connected to their (sub) nodes and
 * expected scope names.
 * @param component - Component to render the template for.
 * @param domNode - Node to compile.
 * @param scope - Scope to extract names from.
 * @param options - Additional compile options.
 * @param options.filter - Callback to exclude some node from being
 * compiled.
 * @param options.ignoreComponents - Indicates if component properties
 * should be traversed or not.
 * @param options.ignoreNestedComponents - Indicates if nested components
 * should be traversed or not.
 * @param options.unsafe - Indicates if full HTML generation should be
 * allowed.
 * @returns Map of compiled templates.
 */
export const compileDomNodeTemplate = <NodeType extends Node = Node>(
    component: TemplateComponent,
    domNode: NodeType,
    scope: ScopeDeclaration = [],
    options: CompilerOptions = {}
): CompiledDomNodeTemplateItem | null => {
    options = {
        ignoreComponents: true,
        ignoreNestedComponents: true,
        unsafe: component.self.renderUnsafe,
        ...options
    }
    const nodeName: string = domNode.nodeName.toLowerCase()
    /*
        NOTE: Slots of nested custom components (recognized by their dash
        in name) should be rendered / controlled by them on their own.
    */
    if (options.ignoreComponents && nodeName.includes('-'))
        return null

    if (options.unsafe) {
        let template: string =
            (domNode as unknown as HTMLElement).innerHTML

        if (
            !template &&
            (domNode as NodeType & {template: string}).template
        )
            template = (domNode as NodeType & {template: string}).template

        if (component.self.hasCode(template)) {
            const result: CompilationResult =
                compile(`\`${template}\``, {scope})

            return {
                domNode,
                children: [],
                error: result.error,
                scopeNames: result.scopeNames,
                template,
                templateFunction: result.templateFunction
            }
        }

        return null
    }

    let template: null | string = null
    if (nodeName === '#text') {
        const content: null | string = domNode.textContent

        if (content && component.self.hasCode(content))
            template = content.replace(/&nbsp;/g, ' ').trim()
    }

    const children: Array<CompiledDomNodeTemplateItem> = []

    const result: CompiledDomNodeTemplateItem = {children, domNode}

    if (template) {
        const compilationResult: CompilationResult =
            compile(`\`${template}\``, {scope})

        result.error = compilationResult.error
        result.scopeNames = compilationResult.scopeNames
        result.template = template
        result.templateFunction = compilationResult.templateFunction
    }

    // Compile content of each nested node.
    let currentDomNode: ChildNode | null = domNode.firstChild
    while (currentDomNode) {
        if (!options.filter || options.filter(currentDomNode)) {
            const result = component.compileDomNodeTemplate(
                currentDomNode,
                scope,
                {
                    ...options,
                    ignoreComponents: options.ignoreNestedComponents
                }
            )

            if (result)
                children.push(result)
        }

        currentDomNode = currentDomNode.nextSibling
    }

    return result
}
/**
 * Evaluates given compiled dom node template against given scope. Logs
 * compilation and evaluation errors as warnings.
 * @param component - Component to render the template for.
 * @param options - Evaluation options.
 * @param scope - Scope to evaluate against.
 * @returns Evaluated string result or null.
 */
export const evaluateCompiledDomNodeTemplate = (
    component: TemplateComponent,
    options: CompiledDomNodeTemplateItem,
    scope: Mapping<unknown>
): null | string => {
    const {domNode, error, templateFunction, scopeNames} = options

    if (!(templateFunction && scopeNames))
        return null

    if (error) {
        void log.warn(
            'Error occurred during compiling node content:',
            error
        )

        return null
    }

    let output: null | string = null

    try {
        output = templateFunction(...scopeNames.map(
            (name: string): unknown => scope[name]
        ))
    } catch (error) {
        void log.warn(
            `Error occurred when "${component.self._name}" is  running`,
            `"${String(templateFunction)}": with bound`,
            `names "${scopeNames.join('", "')}":`,
            `"${error as string}". Rendering node:`,
            domNode
        )
    }

    return output
}
/**
 * Compiles and evaluates given node content and their children. Replaces
 * each node content with their evaluated representation.
 * @param component - Component to render the template for.
 * @param domNode - Node to evaluate.
 * @param scope - Scope to render against.
 * @param options - Compile options.
 * @param options.applyBindings - Indicates whether to apply bindings to
 * given dom nodes.
 * @param options.filter - Callback to exclude some node from being
 * compiled.
 * @param options.ignoreComponents - Indicates if component properties
 * should be traversed or not.
 * @param options.ignoreNestedComponents - Indicates if nested components
 * should be traversed or not.
 * @param options.domNodeTemplateCache - Yet compiled dom nodes to just
 * reference instead of recompiling.
 * @param options.unsafe - Indicates if full HTML generation should be
 * allowed.
 */
export const evaluateDomNodeTemplate = <NodeType extends Node = Node>(
    component: TemplateComponent,
    domNode: NodeType,
    scope: Mapping<unknown> = {},
    options: {
        applyBindings?: boolean
        domNodeTemplateCache?: DomNodeToCompiledTemplateMap
        filter?: (domNode: Node) => boolean
        ignoreComponents?: boolean
        ignoreNestedComponents?: boolean
        unsafe?: boolean
    } = {}
): void => {
    options = {
        domNodeTemplateCache: component.domNodeTemplateCache,
        ignoreComponents: true,
        ignoreNestedComponents: true,
        unsafe: component.self.renderUnsafe,
        ...options
    }
    const domNodeTemplateCache = options.domNodeTemplateCache as
        DomNodeToCompiledTemplateMap

    if (!domNodeTemplateCache.has(domNode)) {
        const compilerOptions: CompilerOptions = {
            filter: options.filter,
            ignoreComponents: options.ignoreComponents,
            ignoreNestedComponents: options.ignoreNestedComponents,
            unsafe: options.unsafe
        }
        const compiledDomNode =
            component.compileDomNodeTemplate(domNode, scope, compilerOptions)
        if (compiledDomNode)
            domNodeTemplateCache.set(domNode, compiledDomNode)
    }

    if (domNodeTemplateCache.has(domNode)) {
        const compiledDomNode = domNodeTemplateCache.get(domNode) as
            CompiledDomNodeTemplateItem

        const output =
            component.evaluateCompiledDomNodeTemplate(compiledDomNode, scope)

        if (output !== null)
            /*
                NOTE: Templates grabbed from a "textarea" start with an empty
                "innerHTML" (see "template" property), so we only check for
                an element here.
            */
            if (options.unsafe && 'innerHTML' in domNode)
                (domNode as unknown as Element).innerHTML = output
            else
                domNode.textContent = output

        if (compiledDomNode.children.length) {
            /**
             * Evaluates given compiled child nodes recursively and
             * replaces their content with their evaluated representation.
             * @param children - Compiled child nodes to evaluate.
             */
            const evaluateChildDomNode = (
                children: Array<CompiledDomNodeTemplateItem>
            ) => {
                for (const childCompiledDomNode of children) {
                    const output =
                        component.evaluateCompiledDomNodeTemplate(
                            childCompiledDomNode, scope
                        )

                    if (output !== null)
                        childCompiledDomNode.domNode.textContent = output

                    if (childCompiledDomNode.children.length)
                        evaluateChildDomNode(childCompiledDomNode.children)
                }
            }
            evaluateChildDomNode(compiledDomNode.children)
        }
    }

    if (options.applyBindings)
        component.applyBindings(domNode, scope)
}
