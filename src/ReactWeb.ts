// #!/usr/bin/env babel-node
// -*- coding: utf-8 -*-
/** @module react */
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
import type {Mapping, TemplateFunction} from 'clientnode'
import type {
    Attributes,
    ComponentType as ReactComponentType,
    ReactElement,
    Ref
} from 'react'
import type {Root as ReactRoot} from 'react-dom/client'

import type {
    ComponentAdapter,
    ComponentType,

    PreCompiledItem,

    ReactComponentBaseProperties,
    PropertyConfiguration,

    ReactRenderBaseItemFactory,
    ReactRenderItemFactory,
    ReactRenderItemsFactory,

    ReactRenderBaseItem,
    ReactRenderItem,
    ReactRenderItems,

    WebComponentAPI,
    WebComponentConfiguration
} from './type'

import {
    compile,
    copy,
    delimitedToCamelCase,
    extend,
    Logger,
    represent
} from 'clientnode'
import {func, NullSymbol, UndefinedSymbol} from 'clientnode/property-types'
import React, {
    createElement,
    createRef,
    forwardRef,
    Fragment,
    memo as memorize,
    useImperativeHandle
} from 'react'
import {flushSync} from 'react-dom'
import {createRoot} from 'react-dom/client'

import Web, {determineTagName} from './Web'
// endregion
export const log = new Logger({name: 'web-component-wrapper.react-web'})
/*
    Live cycle:

    1. Render the React component with properties (defined in a web-component)
       and start listing to "onChange" events.
    2. Reflect component properties to web-component properties and
       attributes (with prevented re-rendering caused by new properties).
    3. Component triggers an "onChange" event (caused by some react event)
       which delivers updated properties to the web-component.
       -> Starting with the first step.
*/
/**
 * Adapter for exposing a React component as a web-component.
 * @property attachWebComponentAdapterIfNotExists - Indicates whether to wrap
 * with a reference wrapper to get updated about internal state changes.
 * @property content - React component to wrap.
 * @property react - React namespace.
 * @property compiledSlots - Cache of yet pre-compiled slot elements.
 * @property preparedSlots - Cache of yet evaluated slot react elements.
 * @property rootReactInstance - Saves determined root react instance.
 * @property self - Back-reference to this class.
 * @property wrapMemorizingWrapper - Determines whether to wrap component with
 * React's memorizing wrapper to cache component render results.
 * @property isWrapped - Indicates whether a React component is wrapped
 * already.
 */
export class ReactWeb<
    TElement = HTMLElement,
    ExternalProperties extends Mapping<unknown> = Mapping<unknown>,
    InternalProperties extends ReactComponentBaseProperties<TElement> =
        Mapping<unknown>
> extends Web<TElement, ExternalProperties, InternalProperties> {
    static attachWebComponentAdapterIfNotExists = true
    static content: ComponentType | string = 'div'
    static react: typeof React = React

    static _name = 'ReactWebComponent'

    unmountOnDisconnect = true

    compiledSlots: (
        Mapping<ReactRenderItemsFactory> &
        {children?: ReactRenderItemsFactory}
    ) = {}
    preparedSlots: Mapping<ReactRenderItems> & {children?: ReactRenderItems} =
        {}
    reactRoot: null | ReactRoot = null
    rootReactInstance: null | ReactWeb = null

    readonly self: typeof ReactWeb = ReactWeb

    wrapMemorizingWrapper: boolean | null = null
    isWrapped = false
    // region live-cycle
    /**
     * Triggered when this component is mounted into the document. Event
     * handlers will be attached and the final render proceeds.
     */
    connectedCallback() {
        this.applyComponentWrapper()

        // NOTE: Can be overwritten during optional root determining.
        this.rootReactInstance = this

        /*
            Attaches event handler, grabs given slots, reflects external
            properties and enqueues first rendering.
        */
        super.connectedCallback()
    }
    /**
     * Triggered when this component is unmounted from the document. Event
     * handlers will be removed and state updated accordingly.
     */
    disconnectedCallback() {
        this.unRender('disconnected')

        if (this.unmountOnDisconnect)
            this.reactRoot?.unmount()

        this.unregisterConnectionState()
    }
    /**
     * Reflects wrapped component state back to web-component's attributes.
     * @param properties - Properties to update in reflected attribute state.
     */
    reflectExternalProperties(properties: Partial<ExternalProperties>) {
        if (this.isRoot)
            super.reflectExternalProperties(properties)
    }
    /**
     * Method that does the rendering job. Should be called when ever state
     * changes should be projected to the hosts dom content.
     * @param reason - Description why rendering is necessary.
     * @param resolveRendering - Indicates whether rendering should be resolved
     * finally. Should be set to "false" via super calls in inherited render
     * methods which do further dom manipulations afterward and resolve the
     * rendering process by their own.
     * @returns A promise resolving when rendering has finished. A promise may
     * be needed for classes inheriting from this class.
     */
    async render(reason = 'unknown', resolveRendering = true): Promise<void> {
        super.unRender('reRender', reason)

        /*
            NOTE: "unRender" has removed all registered event listeners
            including root ones so we have to bind them again (with the newly
            determined scope) before dispatching the "render" event.
        */
        if (this.self.applyRootBinding && this.isRoot) {
            this.determineRenderScope()
            this.applyBinding(this, this.scope)
        }

        this.childComponentInstances = []
        this.renderState.pending = true

        if (this.isRoot)
            this.self.pendingRenderPromises = []

        this.self.pendingRenderPromises.push(this.renderState.promise)

        /*
            NOTE: We prevent a nested React component from self-rendering since
            they will be rendered by highest react parent.
        */
        if (
            this.rootReactInstance !== this as unknown as ReactWeb ||
            !this.dispatchEvent(new CustomEvent(
                'render', {detail: {reason, scope: this.scope}}
            ))
        )
            return this.resolveRenderingPromiseIfSet(reason, resolveRendering)

        this.determineRenderScope()

        if (Object.keys(this.compiledSlots).length === 0)
            this.preCompileSlots()

        this.evaluateSlots({...this.scope, parentInstance: this})
        this.prepareProperties(this.internalProperties)

        this.applyShadowRootIfNotExisting()

        if (this.rootInstance !== this && !this.reactRoot) {
            /*
                Remove template nodes since they will be replaced by reacts
                render result (only necessary when having a dedicated rendering
                target like shadow root and only on first render before React
                takes over DOM management).
            */
            let domNode: ChildNode | null = this.firstChild
            while (domNode) {
                const nextDomNode: ChildNode | null = domNode.nextSibling
                this.removeChild(domNode)
                domNode = nextDomNode
            }
        }

        if (!this.reactRoot) {
            const identifierPrefixCandidate: unknown =
                this.id ||
                this.internalProperties.id ||
                this.externalProperties.id ||
                (this as unknown as { name?: number | string }).name ||
                this.internalProperties.name ||
                this.externalProperties.name

            let identifierPrefix = ''
            if (typeof identifierPrefixCandidate === 'string')
                identifierPrefix = identifierPrefixCandidate

            this.reactRoot = createRoot(this.hostDomNode, {identifierPrefix})
        }

        flushSync(() => {
            this.reactRoot?.render(
                createElement(
                    this.self.content as
                        ReactComponentType<InternalProperties>,
                    this.internalProperties
                )
            )

            void this.resolveRenderingPromiseIfSet(reason, resolveRendering)
        })

        if (resolveRendering)
            await this.renderState.promise
    }
    // endregion
    // region property handling
    /**
     * Generic property setter. Forwards field writes into internal and
     * external property representations.
     *
     * In general, it is a bad idea to write properties which shadow state
     * properties (move to a controlled component instance) and re-set the
     * property to "undefined" later to lose control.
     *
     * The reason causes in avoiding this scenario:
     *
     * 1. Property overwrites the state.
     * 2. State changes but is shadowed by recent changes in property.
     *
     * So the following will be ensured:
     *
     * 1. Property overwrites the state.
     * 2. Property is overwritten to "undefined" to lose control over the
     *    state.
     * 3. Now a state change can be represented back after property adaptions.
     *    (Converts reacts declarative nature into an imperative web-component
     *    style).
     * 4. Further state changes should be communicated back via output events.
     * @param name - Property name to write.
     * @param value - New value to write.
     */
    setPropertyValue(name: string, value: unknown) {
        this.reflectProperties(
            {[name]: copy(value, false, 1)} as
                unknown as
                Partial<ExternalProperties>
        )
        this.setInternalPropertyValue(name, copy(value, false, 1))
    }
    /**
     * Internal property setter. Respects configured aliases.
     * @param name - Property name to write.
     * @param value - New value to write.
     */
    setInternalPropertyValue(name: string, value: unknown) {
        if (value === null)
            value = NullSymbol
        else if (value === undefined)
            value = UndefinedSymbol

        super.setInternalPropertyValue(name, value)
    }
    // endregion
    // region handle slots
    /**
     * Converts given html dom nodes into a compiled function to generate a
     * react-element or a react-element list.
     * @param domNodes - Nodes to convert.
     * @param scope - Additional scope to render subcomponents against.
     * Necessary to bound necessary environment variables into compiled context.
     * @param isFunction - Indicates whether a given render result should be
     * provided as function (render property) with bound parameters environment
     * variable name.
     * @returns Transformed react elements.
     */
    preCompileDomNodes(
        domNodes: Array<Node>, scope: Mapping<unknown> = {}, isFunction = false
    ): ReactRenderItemsFactory {
        // NOTE: We ignore empty text nodes (like React's jsx does).
        domNodes = domNodes.filter((domNode: Node): boolean => (
            domNode.nodeType !== Node.TEXT_NODE ||
            typeof domNode.nodeValue === 'string' &&
            domNode.nodeValue.trim() !== ''
        ))

        if (domNodes.length === 1)
            return this.preCompileDomNode(domNodes[0], scope, isFunction)

        let index = 1
        const result: Array<ReactRenderItemFactory> = []
        for (const node of domNodes) {
            const element = this.preCompileDomNode(
                node, scope, isFunction, index.toString()
            )

            result.push(element)
            index += 1
        }

        if (isFunction)
            return (scope: Mapping<unknown>): ReactRenderItem =>
                ((...parameters: Array<unknown>): ReactRenderItem => {
                    const renderResult: Array<ReactRenderItem> = []

                    for (const factory of result) {
                        const renderItem: ReactRenderItem = factory(scope)
                        if (typeof renderItem === 'function')
                            renderResult.push(renderItem(...parameters))
                    }

                    return createElement(
                        Fragment,
                        {children: renderResult as Array<ReactRenderBaseItem>}
                    )
                }) as ReactRenderItem

        return result
    }
    /**
     * Converts a given html dom node into a react-element.
     * @param domNode - Node to convert.
     * @param scope - Additional scope to render subcomponents against.
     * @param isFunction - Indicates whether given nodes should be provided as
     * function (render property).
     * @param key - Optional key to add to component properties.
     * @returns Transformed react element.
     */
    preCompileDomNode(
        domNode: Node,
        scope: Mapping<unknown> = {},
        isFunction = false,
        key?: string
    ): ReactRenderItemFactory {
        type PreCompiledInternalProperties =
            InternalProperties & {children?: ReactRenderItemsFactory}
        // region render property
        if (isFunction) {
            const node: ReactRenderBaseItemFactory = this.preCompileDomNode(
                domNode,
                {
                    ...scope,
                    data: undefined,
                    firstArgument: undefined,
                    firstParameter: undefined,
                    options: undefined,
                    scope: undefined,
                    parameters: undefined
                },
                false,
                key
            ) as ReactRenderBaseItemFactory

            return (scope: Mapping<unknown>): ReactRenderItem =>
                (...parameters: Array<unknown>): ReactRenderBaseItem => {
                    const firstArgument: unknown = parameters.length > 0 ?
                        parameters[0] :
                        null

                    return node({
                        ...scope,
                        data: firstArgument,
                        firstArgument,
                        firstParameter: firstArgument,
                        options: firstArgument,
                        scope: firstArgument,
                        parameters
                    })
                }
        }
        // endregion
        // region text node
        if (domNode.nodeType === Node.TEXT_NODE) {
            const value: string =
                typeof domNode.nodeValue === 'string' ?
                    domNode.nodeValue.trim() :
                    ''

            const result: ReactRenderItem = (key && value) ?
                createElement(Fragment, {children: value, key}) :
                value ? value : null

            return (): ReactRenderItem => result
        }
        // endregion
        if (!(domNode as Partial<HTMLElement>).getAttributeNames)
            return () => null
        // region native elements and wrapped react components
        /// region prepare type and static properties
        const staticProperties = {} as PreCompiledInternalProperties
        let target: ComponentType | string

        const isComponent = this.self.isReactComponent(domNode)
        if (isComponent) {
            // region pre-compile nested render context
            domNode.determineRenderScope()

            /*
                NOTE: Nested components do not render themselves, so their
                slots have to be compiled here (once).
            */
            if (Object.keys(domNode.compiledSlots).length === 0)
                domNode.preCompileSlots()
            // endregion
            /*
                NOTE: Nested components are already instantiated and connected,
                so use their initialized properties. We need to merge them when
                actually rendering the nested component.
            */

            if (
                key &&
                !Object.prototype.hasOwnProperty.call(staticProperties, 'key')
            )
                staticProperties.key = key

            target = (domNode.constructor as typeof ReactWeb).content
        } else {
            staticProperties.key = key
            target = (domNode as HTMLElement).tagName.toLowerCase()
        }
        /// endregion
        /// region pre-compile dynamic properties
        let knownScopeNames: Array<string> = Object.keys(scope)
        const compiledProperties: Mapping<PreCompiledItem> = {}
        /*
            NOTE: Event handlers have to be bound to the scope they are
            rendered with (e.g. "data" of a render function call) and not to
            the scope known while pre-compiling.
        */
        const eventHandlerFactories: Mapping<
            (runtimeScope: Mapping<unknown>) =>
                (...parameters: Array<unknown>) => void
        > = {}
        for (const attributeName of (domNode as HTMLElement).getAttributeNames(
        )) {
            let value: unknown =
                (domNode as HTMLElement).getAttribute(attributeName)

            if (value === null)
                continue

            let extend = false
            let name = ''
            if (attributeName.startsWith('data-bind-'))
                name = attributeName.substring('data-bind-'.length)
            else if (attributeName.startsWith('bind-'))
                name = attributeName.substring('bind-'.length)

            if (
                name.startsWith('attribute-') ||
                name === 'attributes' ||
                name.startsWith('property-') ||
                name === 'properties'
            ) {
                /*
                    NOTE: "this" in binding expressions refers to the
                    component owning the slot (there is no persistent dom
                    node since React replaces the slot template).
                */
                const {error, originalScopeNames, templateFunction} =
                    compile(
                        value as string,
                        {binding: this, scope: knownScopeNames}
                    )

                if (error) {
                    void log.warn(
                        'Error occurred during compiling given attribute',
                        `binding "${attributeName}" on node:`,
                        domNode,
                        error
                    )
                    continue
                }

                if (name === 'attributes' || name === 'properties')
                    extend = true
                else
                    name = name.startsWith('attribute-') ?
                        name.substring('attribute-'.length) :
                        name.substring('property-'.length)

                value = {originalScopeNames, templateFunction}
            } else if (name.startsWith('on-')) {
                name = delimitedToCamelCase(name)

                if (!Object.prototype.hasOwnProperty.call(scope, 'event'))
                    knownScopeNames = [...knownScopeNames, 'event']
                if (!Object.prototype.hasOwnProperty.call(scope, 'parameters'))
                    knownScopeNames = [...knownScopeNames, 'parameters']
                /*
                    NOTE: We pre-compile event listener since they should
                    usually be called more than it would be re-rendered.
                */
                const {
                    error, originalScopeNames, scopeNames, templateFunction
                } = compile(
                    value as string,
                    {binding: this, execute: true, scope: knownScopeNames}
                )

                if (error) {
                    void log.warn(
                        'Error occurred during compiling given event',
                        `binding "${attributeName}" on node:`,
                        domNode,
                        error
                    )
                    continue
                }

                const eventHandler: TemplateFunction = templateFunction
                const expression = value as string

                /*
                    NOTE: Properties of components are evaluated already by
                    them self (see note below).
                */
                if (!isComponent)
                    eventHandlerFactories[name] = (
                        runtimeScope: Mapping<unknown>
                    ) => (...parameters: Array<unknown>): void => {
                        const handlerScope: Mapping<unknown> = {
                            ...runtimeScope,
                            event: parameters[0],
                            parameters
                        }

                        try {
                            eventHandler(
                                /*
                                    NOTE: We want to be ensured to have the
                                    same ordering as we have for the scope
                                    names. So simple using
                                    "...Object.values(scope)" is not
                                    appreciate here.
                                */
                                ...originalScopeNames.map(
                                    (name: string): unknown =>
                                        handlerScope[name]
                                )
                            )
                        } catch (error) {
                            void log.warn(
                                'Error occurred during processing given',
                                `event binding "${attributeName}" on node: `,
                                domNode,
                                `Given expression "${expression}" could`,
                                'not be evaluated with given scope names',
                                `"${scopeNames.join('", "')}":`,
                                represent(error)
                            )
                        }
                    }

                continue
            } else
                name = attributeName

            const mapping: Mapping = {class: 'className', for: 'htmlFor'}
            if (Object.prototype.hasOwnProperty.call(mapping, name))
                name = mapping[name]

            name = delimitedToCamelCase(name)

            if ((value as PreCompiledItem | null)?.originalScopeNames)
                // NOTE: "''" marks a property set like in JSX "{...props}".
                compiledProperties[extend ? '' : name] =
                    value as PreCompiledItem
            else if (!isComponent)
                /*
                    NOTE: Properties of components are evaluated already by
                    them self and set as "internalProperties". Those
                    properties, which need to be evaluated against the parent
                    scope, should be marked via the "bind-property-" prefix.
                    That's why they are omitted here.
                */
                (staticProperties as Mapping<unknown>)[name] = value
        }
        /// endregion
        /// region pre-compiled nested nodes of native elements
        if (!isComponent) {
            const childNodes: Array<Node> = Array.from(domNode.childNodes)
            if (childNodes.length)
                (staticProperties.children as ReactRenderItemsFactory) =
                    this.preCompileDomNodes(childNodes, scope)
        }
        /// endregion
        /// region create evaluable render function
        return (runtimeScope: Mapping<unknown>): ReactElement => {
            // region prepare scope
            runtimeScope = {...scope, ...runtimeScope}
            runtimeScope.scope = runtimeScope
            // endregion
            let properties: InternalProperties = {...staticProperties}
            // region evaluate dynamic properties
            for (const [name, createEventHandler] of Object.entries(
                eventHandlerFactories
            ))
                (properties as Mapping<unknown>)[name] =
                    createEventHandler(runtimeScope)

            for (const [
                name, {originalScopeNames, templateFunction}
            ] of Object.entries(compiledProperties)) {
                const value: unknown = templateFunction(
                    ...originalScopeNames.map((name: string): unknown =>
                        runtimeScope[name]
                    )
                )

                if (name === '')
                    properties = {...properties, ...value as Mapping<unknown>}
                else
                    (properties as Mapping<unknown>)[name] = value
            }
            // endregion
            // region prepare react specific element property handling
            if (
                Object.prototype.hasOwnProperty.call(properties, 'innerHTML')
            ) {
                properties.dangerouslySetInnerHTML = {
                    __html: properties.innerHTML as string
                }

                delete properties.children
                delete properties.innerHTML
            }

            if (
                Object.prototype.hasOwnProperty.call(properties, 'textContent')
            ) {
                properties.children = properties.textContent as string

                delete properties.textContent
            } else if (isComponent) {
                // region evaluate nested render contexts
                /*
                    NOTE: Properties of components are evaluated already by
                    them self and set as "internalProperties". Those
                    properties, which need to be evaluated against the parent
                    scope, should be marked via the "bind-property-" prefix.
                */
                properties = {
                    ...domNode.internalProperties as
                        PreCompiledInternalProperties,
                    ...properties
                }
                runtimeScope = {
                    ...properties, ...runtimeScope, parentInstance: domNode
                }

                domNode.evaluateSlots(runtimeScope)
                domNode.prepareProperties(properties)
                // endregion
            } else if (properties.children)
                properties.children = this.evaluatePreCompiledDomNodes(
                    properties.children as ReactRenderItemsFactory,
                    runtimeScope
                ) as Array<ReactRenderBaseItem>
            // endregion
            return createElement(target as ReactComponentType, properties)
        }
        /// endregion
        // endregion
    }
    /**
     * Evaluates given pre-compiled nodes into a single react element or a
     * React element list.
     * @param nodes - Pre-compiled nodes.
     * @param scope - Additional scope to render subcomponents against.
     * @returns Transformed react elements.
     */
    evaluatePreCompiledDomNodes(
        nodes: ReactRenderItemsFactory, scope: Mapping<unknown> = {}
    ): ReactRenderItems {
        if (!Array.isArray(nodes))
            return nodes(scope)

        if (nodes.length === 1)
            return nodes[0](scope)

        const result: Array<ReactRenderItem> = []
        for (const node of nodes) {
            const element: ReactRenderItem = node(scope)

            if (element)
                result.push(element)
        }

        return result
    }
    /**
     * Pre compiles and caches determined slots.
     */
    preCompileSlots() {
        for (const name in this.slots)
            if (this.slots[name] && name !== 'default')
                this.compiledSlots[name] = this.preCompileDomNode(
                    this.slots[name],
                    {...this.scope, parentInstance: this},
                    ([func, 'function'] as Array<PropertyConfiguration>)
                        .includes(this.self.propertyTypes[name])
                )

        if (this.slots.default && this.slots.default.length > 0)
            this.compiledSlots.children = this.preCompileDomNodes(
                this.slots.default,
                {...this.scope, parentInstance: this},
                ([func, 'function'] as Array<PropertyConfiguration>)
                    .includes(this.self.propertyTypes.children)
            )
    }
    /**
     * Evaluates pre-compiled slots.
     * @param scope - To render again.
     */
    evaluateSlots(scope: Mapping<unknown>) {
        this.preparedSlots = {}

        for (const name in this.compiledSlots)
            if (Object.prototype.hasOwnProperty.call(this.compiledSlots, name))
                if (name === 'children')
                    this.preparedSlots.children =
                        this.evaluatePreCompiledDomNodes(
                            this.compiledSlots[name] as
                                Array<ReactRenderItemFactory>,
                            scope
                        )
                else
                    this.preparedSlots[name] = (
                        this.compiledSlots[name] as ReactRenderItemFactory
                    )(scope)
    }
    // endregion
    // region helper
    /**
     * Determines if the given element type is a react-wrapped component.
     * @param domNode - Node to determine from.
     * @returns Boolean indicator.
     */
    static isReactComponent(domNode: Node): domNode is ReactWeb {
        const type: typeof ReactWeb = domNode.constructor as typeof ReactWeb

        return (
            typeof type.content === 'object' &&
            (
                !type.attachWebComponentAdapterIfNotExists ||
                type.content.webComponentAdapterWrapped === 'react'
            )
        )
    }
    /**
     * Determines initial root and react root who initializes their rendering
     * digests.
     */
    determineRootBinding() {
        super.determineRootBinding()

        let currentElement: Node | null = this.parentNode
        while (currentElement) {
            if (this.self.isReactComponent(currentElement)) {
                this.rootReactInstance = currentElement
                break
            }

            currentElement = currentElement.parentNode
        }
    }
    /**
     * Applies missing forward ref and or memorizing wrapper to a current react
     * component.
     */
    applyComponentWrapper(): void {
        if (typeof this.self.content === 'string' || this.isWrapped)
            return

        this.isWrapped = true

        const wrapped: ComponentType =
            this.self.content.wrapped as ComponentType | undefined ||
            this.self.content

        if (this.self.content.webComponentAdapterWrapped) {
            if (this.wrapMemorizingWrapper) {
                this.self.content =
                    memorize(this.self.content as ReactComponentType)
                this.self.content.wrapped = wrapped
            }
        } else if (this.self.attachWebComponentAdapterIfNotExists) {
            if (!this.self.content.displayName)
                this.self.content.displayName = this.self._name

            this.self.content = forwardRef((
                properties: Attributes & Mapping<unknown>,
                reference: Ref<ComponentAdapter<Attributes>>
            ): ReactElement => {
                useImperativeHandle(
                    reference,
                    (): ComponentAdapter<Attributes> => ({properties}),
                    [properties]
                )

                return createElement(wrapped as ReactComponentType, properties)
            }) as ComponentType

            if (
                this.wrapMemorizingWrapper ||
                this.wrapMemorizingWrapper === null
            )
                this.self.content =
                    memorize(this.self.content as ReactComponentType)

            this.self.content.wrapped = wrapped
            this.self.content.webComponentAdapterWrapped = 'react'
        } else if (this.wrapMemorizingWrapper) {
            this.self.content =
                memorize(this.self.content as ReactComponentType)
            this.self.content.wrapped = wrapped
        }
    }
    /**
     * Prepares a given properties object to render against the current
     * component. Creates a reference for being recognized of reacts internal
     * state updates.
     * @param properties - Properties to prepare.
     */
    prepareProperties(properties: InternalProperties) {
        extend(properties, this.preparedSlots as Partial<InternalProperties>)

        this.self.removeKnownUnwantedPropertyKeys(this.self, properties)

        /*
            NOTE: Provide instance if and only if not explicitly requested from
            parent via properties.
        */
        if (!properties.ref) {
            this.instance = createRef() as {current?: ComponentAdapter}
            properties.ref = (reference: ComponentAdapter) => {
                if (this.instance)
                    this.instance.current = reference
                else
                    this.instance = {current: reference}

                this.reflectInstanceProperties()
            }
        }
    }
    /**
     * Updates the current component instance and reflects newly determined
     * properties.
     */
    reflectInstanceProperties = () => {
        if (
            this.instance?.current &&
            (
                this.instance as {current: ComponentAdapter<InternalProperties>}
            ).current.properties
        )
            this.reflectProperties(
                (this.instance as {current: ComponentAdapter}).current
                    .properties as Partial<ExternalProperties>
            )
    }
    /**
     * Removes unwanted known and not specified properties from a given
     * properties object (usually added by dev-tools).
     * @param target - ReactElement where properties belong to.
     * @param properties - Properties object to trim.
     */
    static removeKnownUnwantedPropertyKeys(
        target: typeof ReactWeb, properties: Mapping<unknown>
    ): void {
        if (typeof target.content === 'string')
            return

        // NOTE: Known root of errors caused by browser dev-tools.
        for (const name of ['isRoot', 'isTrusted', '__composed'] as const)
            if (
                Object.prototype.hasOwnProperty.call(properties, name) &&
                (
                    (
                        Object.prototype.hasOwnProperty.call(
                            target.content, 'propTypes'
                        ) &&
                        !Object.prototype.hasOwnProperty.call(
                            target.content.propTypes, name
                        )
                    ) ||
                    (
                        Object.prototype.hasOwnProperty.call(
                            target.content, 'wrapped'
                        ) &&
                        Object.prototype.hasOwnProperty.call(
                            target.content.wrapped, 'propTypes'
                        ) &&
                        !Object.prototype.hasOwnProperty.call(
                            (
                                target.content.wrapped as
                                    WebComponentConfiguration
                            ).propTypes,
                            name
                        )
                    )
                )
            )
                delete properties[name]
    }
    // endregion
}
export const api: WebComponentAPI<
    HTMLElement,
    Mapping<unknown>,
    ReactComponentBaseProperties,
    typeof ReactWeb
> = {
    component: ReactWeb,
    register: (tagName: string = determineTagName(ReactWeb._name)) => {
        customElements.define(tagName, ReactWeb)
    }
}
export default ReactWeb
